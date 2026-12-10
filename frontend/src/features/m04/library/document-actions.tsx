"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText, type ApiResult } from "@/lib/api-client";
import { acceptedExtensions } from "../shared/format-meta";
import { useUploads } from "../shared/upload-tray";
import { folderOptions } from "./folder-tree";
import { LinkDialog } from "./library-actions";
import { ShareDialog, type ShareSource } from "./share-dialog";
import type { DocumentRowView, FolderView } from "./types";

type UsageDetails = {
  shares?: Array<string | { className: string }>;
  lessons?: Array<string | { lessonCode: string }>;
  journals?: Array<string | { journalCode: string }>;
};

/** Có danh sách nơi đang dùng trong chi tiết lỗi hay không. */
export function hasUsage(details: unknown): details is UsageDetails {
  const value = details as UsageDetails | undefined;
  return Boolean(
    value?.shares?.length || value?.lessons?.length || value?.journals?.length,
  );
}

/** Câu "nơi dùng" khi không bỏ được (`DOCUMENT_IN_USE`, `VERSION_IN_USE`). */
export function useInUseText() {
  const t = useTranslations();
  return (details: UsageDetails | undefined) => {
    const pick = <K extends string>(row: string | Record<K, string>, key: K) =>
      typeof row === "string" ? row : row[key];
    const parts = [
      ...(details?.shares ?? []).map((row) =>
        t("m04LibraryInUseClass", { name: pick(row, "className") }),
      ),
      ...(details?.lessons ?? []).map((row) =>
        t("m04LibraryInUseLesson", { code: pick(row, "lessonCode") }),
      ),
      ...(details?.journals ?? []).map((row) =>
        t("m04LibraryInUseJournal", { code: pick(row, "journalCode") }),
      ),
    ];
    return t("m04LibraryInUseText", { places: parts.join(", ") });
  };
}

type Dialog =
  | { kind: "rename"; row: DocumentRowView }
  | { kind: "move"; rows: DocumentRowView[] }
  | { kind: "tag"; rows: DocumentRowView[] }
  | { kind: "trash"; rows: DocumentRowView[] }
  | { kind: "link"; row: DocumentRowView }
  | { kind: "share"; source: ShareSource }
  | null;

/**
 * Thao tác trên tài liệu dùng chung cho danh sách và trang chi tiết: đổi tên,
 * di chuyển, gắn nhãn, sao chép, yêu thích, vào thùng rác, phiên bản mới,
 * chia sẻ. `dialogs` phải được render.
 */
export function useDocumentActions({
  folders,
  onChanged,
}: {
  folders: FolderView[];
  onChanged?: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const inUseText = useInUseText();
  const uploads = useUploads();
  const fileInput = useRef<HTMLInputElement>(null);
  const versionTarget = useRef<string | null>(null);
  const nameId = useId();
  const folderId = useId();
  const tagId = useId();
  const [dialog, setDialog] = useState<Dialog>(null);

  const refresh = () => {
    onChanged?.();
    router.refresh();
  };

  /** Gọi thao tác hàng loạt; `done` có giá trị thì tự báo thành công. */
  async function bulk(
    body: Record<string, unknown>,
    done?: string,
  ): Promise<ApiResult> {
    const result = await apiRequest<{
      succeeded: number;
      failed: number;
      results: Array<{ ok: boolean; code?: string; details?: UsageDetails }>;
    }>("/api/m04/documents/bulk", { body });
    if (!result.ok) return result;
    const failures = result.data.results.filter((row) => !row.ok);
    if (failures.length) {
      const first = failures[0]!;
      toast.error(
        hasUsage(first.details)
          ? inUseText(first.details)
          : t("m04LibraryBulkPartial", {
              ok: result.data.succeeded,
              failed: result.data.failed,
              reason: errorText(first.code),
            }),
      );
      if (!result.data.succeeded) return { ok: false, code: "HANDLED" };
    }
    if (result.data.succeeded && done) toast.success(done);
    refresh();
    return { ok: true, data: null };
  }

  const open = {
    rename: (row: DocumentRowView) => setDialog({ kind: "rename", row }),
    move: (rows: DocumentRowView[]) => setDialog({ kind: "move", rows }),
    tag: (rows: DocumentRowView[]) => setDialog({ kind: "tag", rows }),
    trash: (rows: DocumentRowView[]) => setDialog({ kind: "trash", rows }),
    share: (source: ShareSource) => setDialog({ kind: "share", source }),
    newVersion: (row: DocumentRowView) => {
      if (row.kind === "LINK") return setDialog({ kind: "link", row });
      versionTarget.current = row.id;
      fileInput.current?.click();
    },
    favorite: (rows: DocumentRowView[], favorite: boolean) =>
      void bulk(
        {
          action: favorite ? "favorite" : "unfavorite",
          documentIds: rows.map((row) => row.id),
        },
        favorite ? t("m04LibraryFavoriteDone") : t("m04LibraryUnfavoriteDone"),
      ),
    copy: async (row: DocumentRowView) => {
      const result = await apiRequest(`/api/m04/documents/${row.id}/copy`, {
        body: {},
      });
      if (!result.ok) return void toast.error(errorText(result.code));
      toast.success(t("m04LibraryCopyDone", { name: row.name }));
      refresh();
    },
  };

  const close = (next: boolean) => (next ? undefined : setDialog(null));
  const options = folderOptions(folders, t("m04LibraryAll"));

  const dialogs = (
    <>
      <input
        ref={fileInput}
        type="file"
        hidden
        tabIndex={-1}
        accept={acceptedExtensions("DOCUMENT_FILE").join(",")}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file || !versionTarget.current) return;
          uploads.enqueue([file], {
            purpose: "DOCUMENT_FILE",
            context: { documentId: versionTarget.current },
            onReady: () => refresh(),
          });
          setTimeout(() => router.refresh(), 1500);
        }}
      />
      {dialog?.kind === "rename" ? (
        <ActionDialog
          open
          onOpenChange={close}
          title={t("m04LibraryRenameTitle")}
          successText={t("m04LibraryRenameDone")}
          submitLabel={t("m04LibraryRename")}
          reason={false}
          onSubmit={(form) =>
            apiRequest(`/api/m04/documents/${dialog.row.id}`, {
              method: "PATCH",
              body: {
                expectedVersion: dialog.row.version,
                name: String(form.get("name") ?? ""),
              },
            })
          }
        >
          <Field>
            <FieldLabel htmlFor={nameId}>
              {t("m04LibraryDocumentName")}
            </FieldLabel>
            <Input
              id={nameId}
              name="name"
              required
              maxLength={200}
              defaultValue={dialog.row.name}
              autoFocus
            />
          </Field>
        </ActionDialog>
      ) : null}
      {dialog?.kind === "move" ? (
        <ActionDialog
          open
          onOpenChange={close}
          title={t("m04LibraryMoveTitle", { count: dialog.rows.length })}
          successText={t("m04LibraryMoveDone", { count: dialog.rows.length })}
          description={t("m04LibraryMoveHint")}
          submitLabel={t("m04LibraryMoveHere")}
          reason={false}
          onSubmit={(form) =>
            bulk({
              action: "move",
              documentIds: dialog.rows.map((row) => row.id),
              folderId: String(form.get("folderId") ?? ""),
            })
          }
        >
          <Field>
            <FieldLabel htmlFor={folderId}>
              {t("m04LibraryTargetFolder")}
            </FieldLabel>
            <NativeSelect
              id={folderId}
              name="folderId"
              defaultValue={dialog.rows[0]?.folderId}
            >
              {options.map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </ActionDialog>
      ) : null}
      {dialog?.kind === "tag" ? (
        <ActionDialog
          open
          onOpenChange={close}
          title={t("m04LibraryTagTitle", { count: dialog.rows.length })}
          successText={t("m04LibraryTagDone")}
          submitLabel={t("m04LibraryTagSubmit")}
          reason={false}
          onSubmit={(form) =>
            bulk({
              action: "tag",
              documentIds: dialog.rows.map((row) => row.id),
              tag: String(form.get("tag") ?? ""),
            })
          }
        >
          <Field>
            <FieldLabel htmlFor={tagId}>{t("m04LibraryTag")}</FieldLabel>
            <Input id={tagId} name="tag" required maxLength={30} autoFocus />
          </Field>
        </ActionDialog>
      ) : null}
      {dialog?.kind === "trash" ? (
        <ActionDialog
          open
          onOpenChange={close}
          title={t("m04LibraryTrashTitle", { count: dialog.rows.length })}
          successText={t("m04LibraryTrashDone", { count: dialog.rows.length })}
          description={t("m04LibraryTrashHint")}
          submitLabel={t("m04LibraryTrashSubmit")}
          destructive
          reason={false}
          onSubmit={() =>
            bulk({
              action: "trash",
              documentIds: dialog.rows.map((row) => row.id),
            })
          }
        />
      ) : null}
      {dialog?.kind === "link" ? (
        <LinkDialog open onOpenChange={close} documentId={dialog.row.id} />
      ) : null}
      {dialog?.kind === "share" ? (
        <ShareDialog
          open
          onOpenChange={close}
          source={dialog.source}
          onDone={onChanged}
        />
      ) : null}
    </>
  );

  return { open, dialogs };
}
