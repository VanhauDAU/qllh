"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Eye, Paperclip, Plus, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { DocumentPicker, type PickedVersion } from "./document-picker";
import {
  FormatTile,
  ShareStateBadge,
  documentHref,
  useVersionLine,
  useVersionPreview,
} from "./library-parts";
import type { ShareState, VersionView } from "./types";

type LessonDocument = {
  id: string;
  documentId: string;
  documentCode: string;
  documentName: string;
  kind: "FILE" | "LINK";
  version: VersionView;
  shareId: string | null;
  shareState: ShareState | null;
  pending: boolean;
};

type LessonDocuments = {
  lessonId: string;
  published: boolean;
  items: LessonDocument[];
};

/**
 * "Tài liệu buổi" ngay trong chi tiết buổi của Lịch dạy (thiết kế 12.3,
 * `DOCUMENT-041–043`): xem tài liệu đã gắn, thêm từ kho, gỡ khỏi buổi —
 * không phải sang tab lớp rồi tìm lại buổi. Buổi nháp: tài liệu chờ tới khi
 * công bố buổi mới chia sẻ cho lớp. Gỡ khỏi buổi không thu hồi chia sẻ.
 */
export function LessonDocumentsSection({
  lessonId,
  lessonCode,
  editable,
}: {
  lessonId: string;
  lessonCode: string;
  /** Giáo viên sửa được buổi (lớp còn mở, buổi chưa hủy). */
  editable: boolean;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const versionLine = useVersionLine();
  const preview = useVersionPreview();
  const query = useApiQuery<LessonDocuments>(
    `/api/m04/lessons/${encodeURIComponent(lessonId)}/documents`,
    { keepPrevious: true },
  );
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Tài liệu cần xác nhận chia sẻ cho lớp trước khi gắn vào buổi đã công bố. */
  const [confirm, setConfirm] = useState<{
    picked: PickedVersion[];
    unshared: PickedVersion[];
  } | null>(null);
  const [removing, setRemoving] = useState<LessonDocument | null>(null);
  const data = query.data;
  const refresh = () => void query.refetch();

  const request = (picked: PickedVersion[], confirmShare: boolean) =>
    apiRequest<{ attached: number; pending: boolean }>(
      `/api/m04/lessons/${encodeURIComponent(lessonId)}/documents`,
      {
        body: {
          versionIds: picked.map((item) => item.versionId),
          confirmShare,
        },
      },
    );

  async function attach(picked: PickedVersion[]) {
    setBusy(true);
    const result = await request(picked, false);
    setBusy(false);
    if (result.ok) {
      toast.success(
        result.data.pending
          ? t("m04LibraryLessonAttachedPending", {
              count: result.data.attached,
            })
          : t("m04LibraryLessonAttached", { count: result.data.attached }),
      );
      refresh();
      return;
    }
    if (result.code === "SHARES_CONFIRMATION_REQUIRED") {
      const ids = new Set(
        Array.isArray(result.details?.versionIds)
          ? (result.details.versionIds as string[])
          : [],
      );
      setConfirm({
        picked,
        unshared: picked.filter((item) => ids.has(item.versionId)),
      });
      return;
    }
    toast.error(errorText(result.code));
  }

  const items = data?.items ?? null;

  return (
    <section
      className="min-w-0 space-y-2"
      aria-labelledby={`lesson-docs-${lessonId}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3
          id={`lesson-docs-${lessonId}`}
          className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase"
        >
          <Paperclip aria-hidden className="size-3.5" />
          {t("m04LibraryLessonDocuments")}
          {items?.length ? (
            <span className="tabular-nums">({items.length})</span>
          ) : null}
        </h3>
        {editable ? (
          <Button
            variant="ghost"
            size="sm"
            className="min-h-9"
            disabled={busy}
            onClick={() => setPicking(true)}
          >
            <Plus aria-hidden />
            {t("m04LibraryLessonAdd")}
          </Button>
        ) : null}
      </div>

      {!items && query.error ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {errorText(query.error.code)}
          <Button variant="outline" size="sm" onClick={refresh}>
            {t("retry")}
          </Button>
        </p>
      ) : !items ? (
        <Skeleton className="h-12" />
      ) : items.length ? (
        <ul className="space-y-1.5" aria-busy={query.isFetching}>
          {items.map((item) => {
            const name = item.documentName;
            return (
              <li
                key={item.id}
                className="flex min-w-0 items-center gap-2 rounded-lg border bg-card px-2 py-1.5"
              >
                <FormatTile group={item.version.group} className="size-9" />
                <div className="min-w-0 flex-1">
                  <Link
                    href={documentHref(item.documentId)}
                    className="block truncate text-sm font-medium hover:underline"
                  >
                    {name}
                  </Link>
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{versionLine(item.version)}</span>
                    {item.pending ? (
                      <StatusBadge
                        status="PENDING"
                        label={
                          data!.published
                            ? t("m04LibraryLessonNotShared")
                            : t("m04LibraryLessonPending")
                        }
                      />
                    ) : item.shareState ? (
                      <ShareStateBadge state={item.shareState} />
                    ) : null}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-10"
                  aria-label={t("m04LibraryPreviewNamed", { name })}
                  onClick={() => preview.open(name, item.version)}
                >
                  <Eye />
                </Button>
                {editable ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 text-muted-foreground hover:text-destructive"
                    aria-label={t("m04LibraryLessonRemoveNamed", { name })}
                    onClick={() => setRemoving(item)}
                  >
                    <X />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
          {editable
            ? t("m04LibraryLessonEmptyHint")
            : t("m04LibraryLessonEmpty")}
        </p>
      )}

      {data && !data.published && items?.length ? (
        <p className="text-xs text-muted-foreground">
          {t("m04LibraryLessonDraftHint")}
        </p>
      ) : null}

      <DocumentPicker
        open={picking}
        onOpenChange={setPicking}
        multiple
        onPick={(versions) => {
          if (versions.length) void attach(versions);
        }}
      />

      {confirm ? (
        <ActionDialog
          open
          onOpenChange={(open) => (open ? undefined : setConfirm(null))}
          title={t("m04LibraryLessonConfirmTitle", {
            count: confirm.unshared.length,
          })}
          description={t("m04LibraryLessonConfirmHint", { code: lessonCode })}
          submitLabel={t("m04LibraryLessonConfirmSubmit")}
          successText={t("m04LibraryLessonAttachedShared")}
          reason={false}
          onSubmit={async () => {
            const result = await request(confirm.picked, true);
            if (result.ok) refresh();
            return result;
          }}
        >
          <ul className="grid gap-1 rounded-lg bg-muted/50 p-3 text-sm">
            {confirm.unshared.map((item) => (
              <li key={item.versionId} className="truncate">
                • {item.name}
              </li>
            ))}
          </ul>
        </ActionDialog>
      ) : null}

      {removing ? (
        <ActionDialog
          open
          onOpenChange={(open) => (open ? undefined : setRemoving(null))}
          title={t("m04LibraryLessonRemoveTitle", {
            name: removing.documentName,
            code: lessonCode,
          })}
          description={t("m04LibraryLessonRemoveHint")}
          submitLabel={t("m04LibraryLessonRemove")}
          successText={t("m04LibraryLessonRemoved")}
          destructive
          reason={false}
          onSubmit={async () => {
            const result = await apiRequest(
              `/api/m04/lessons/${encodeURIComponent(lessonId)}/documents/${encodeURIComponent(removing.id)}`,
              { method: "DELETE" },
            );
            if (result.ok) refresh();
            return result;
          }}
        />
      ) : null}
      {preview.dialog}
    </section>
  );
}
