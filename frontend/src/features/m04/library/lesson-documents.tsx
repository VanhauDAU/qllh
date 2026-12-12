"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ChevronDown,
  Eye,
  FolderOpen,
  Link2,
  Paperclip,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { fileExtension } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { toast } from "@qllh/ui/components/sonner";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { acceptedExtensions } from "../shared/format-meta";
import { UPLOAD_BATCH_MAX, useUploads } from "../shared/upload-tray";
import { DocumentPicker, type PickedVersion } from "./document-picker";
import { LinkDialog } from "./library-actions";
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
 * "Tài liệu buổi" ngay trong chi tiết buổi (thiết kế 12.3,
 * `DOCUMENT-041–043`): xem tài liệu đã gắn, gỡ khỏi buổi, và thêm tài liệu
 * bằng ba cách — chọn từ kho, tải tệp lên, thêm liên kết (YouTube, Drive…) —
 * không phải sang trang Tài liệu rồi quay lại. Tài liệu mới vào thư mục gốc
 * của kho; người dùng đã chọn thêm cho buổi này nên được gắn kèm xác nhận chia
 * sẻ (hộp thêm nói rõ điều đó). Buổi nháp: tài liệu chờ tới khi công bố buổi
 * mới chia sẻ cho lớp. Gỡ khỏi buổi không thu hồi chia sẻ.
 */
export function LessonDocumentsSection({
  lessonId,
  lessonCode,
  editable,
  compact = false,
}: {
  lessonId: string;
  lessonCode: string;
  /** Giáo viên sửa được buổi (lớp còn mở, buổi chưa hủy). */
  editable: boolean;
  compact?: boolean;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const uploads = useUploads();
  const fileInput = useRef<HTMLInputElement>(null);
  const versionLine = useVersionLine();
  const preview = useVersionPreview();
  const query = useApiQuery<LessonDocuments>(
    `/api/m04/lessons/${encodeURIComponent(lessonId)}/documents`,
    { keepPrevious: true },
  );
  const [picking, setPicking] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Tài liệu cần xác nhận chia sẻ cho lớp trước khi gắn vào buổi đã công bố. */
  const [confirm, setConfirm] = useState<{
    picked: PickedVersion[];
    unshared: PickedVersion[];
  } | null>(null);
  const [removing, setRemoving] = useState<LessonDocument | null>(null);
  const data = query.data;
  const refresh = () => void query.refetch();

  const request = (picked: { versionId: string }[], confirmShare: boolean) =>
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

  /**
   * Tải tệp từ máy vào thư mục gốc của kho rồi tự gắn vào buổi khi tệp sẵn
   * sàng. Trùng tên thì lưu thành tên gợi ý, không bao giờ ghi đè
   * (`DOCUMENT-016`). Tiến độ hiện ở khay tải lên chung; đóng hộp chi tiết
   * vẫn tải tiếp và vẫn gắn.
   */
  async function uploadFiles(input: FileList | null) {
    if (!input?.length) return;
    const files = Array.from(input).slice(0, UPLOAD_BATCH_MAX);
    if (input.length > UPLOAD_BATCH_MAX)
      toast.warning(
        t("m04UploadBatchLimit", {
          max: UPLOAD_BATCH_MAX,
          count: input.length - UPLOAD_BATCH_MAX,
        }),
      );
    const check = await apiRequest<{
      conflicts: { fileName: string; suggestion: string }[];
    }>("/api/m04/documents/name-check", {
      body: { names: files.map((file) => file.name) },
    });
    if (!check.ok) {
      toast.error(errorText(check.code));
      return;
    }
    const rename = new Map(
      check.data.conflicts.map((item) => [item.fileName, item.suggestion]),
    );
    const named = files.map((file) => {
      const suggestion = rename.get(file.name);
      if (!suggestion) return file;
      const extension = fileExtension(file.name);
      return new File(
        [file],
        `${suggestion}${extension ? `.${extension}` : ""}`,
        { type: file.type },
      );
    });
    uploads.enqueue(named, {
      purpose: "DOCUMENT_FILE",
      context: {},
      onReady: (result, file) => {
        if (!result.versionId) return;
        void request([{ versionId: result.versionId }], true).then(
          (attached) => {
            if (attached.ok) {
              toast.success(
                t("m04LibraryLessonUploadAttached", {
                  name: file.name,
                  code: lessonCode,
                }),
              );
              refresh();
            } else toast.error(errorText(attached.code));
          },
        );
      },
    });
    toast.info(
      t("m04LibraryLessonUploadQueued", {
        count: named.length,
        code: lessonCode,
      }),
    );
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
          className={cn(
            "flex min-w-0 items-center gap-1.5 font-semibold",
            compact ? "text-base" : "text-xs text-muted-foreground uppercase",
          )}
        >
          <Paperclip aria-hidden className="size-3.5" />
          {t("m04LibraryLessonDocuments")}
          {items?.length ? (
            <span className="tabular-nums">({items.length})</span>
          ) : null}
        </h3>
        {editable ? (
          <>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              tabIndex={-1}
              accept={acceptedExtensions("DOCUMENT_FILE").join(",")}
              onChange={(event) => {
                void uploadFiles(event.target.files);
                event.target.value = "";
              }}
            />
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={busy}
                render={
                  <Button
                    variant={compact ? "secondary" : "ghost"}
                    size="sm"
                    className={compact ? "min-h-11 rounded-xl px-3" : "min-h-9"}
                  />
                }
              >
                <Plus aria-hidden />
                {t("m04LibraryLessonAdd")}
                <ChevronDown aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className={cn(
                  "w-64",
                  compact && "[&_[role=menuitem]]:min-h-11",
                )}
              >
                <DropdownMenuItem onClick={() => setPicking(true)}>
                  <FolderOpen />
                  {t("m04LibraryLessonPick")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="font-normal">
                    {t("m04LibraryLessonNewLabel")}
                  </DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => fileInput.current?.click()}>
                    <Upload />
                    {t("m04LibraryLessonUpload")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setLinkOpen(true)}>
                    <Link2 />
                    {t("m04LibraryLessonAddLink")}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}
      </div>

      {!items && query.error ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {errorText(query.error.code)}
          <Button
            variant="outline"
            size="sm"
            className={compact ? "min-h-11" : undefined}
            onClick={refresh}
          >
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
                className={cn(
                  "flex min-w-0 items-center gap-2 py-1.5",
                  compact
                    ? "border-b last:border-b-0"
                    : "rounded-lg border bg-card px-2",
                )}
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
                  className={compact ? "size-11" : "size-10"}
                  aria-label={t("m04LibraryPreviewNamed", { name })}
                  onClick={() => preview.open(name, item.version)}
                >
                  <Eye />
                </Button>
                {editable ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                      "text-muted-foreground hover:text-destructive",
                      compact ? "size-11" : "size-10",
                    )}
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
        <p
          className={cn(
            "text-sm text-muted-foreground",
            !compact && "rounded-lg border border-dashed px-3 py-2.5",
          )}
        >
          {editable && !compact
            ? t("m04LibraryLessonEmptyHint")
            : t("m04LibraryLessonEmpty")}
        </p>
      )}

      {data && !data.published && items?.length ? (
        <p className="text-xs text-muted-foreground">
          {t("m04LibraryLessonDraftHint")}
        </p>
      ) : null}

      {editable ? (
        <LinkDialog
          open={linkOpen}
          onOpenChange={setLinkOpen}
          description={t("m04LibraryLessonLinkHint", { code: lessonCode })}
          successText={t("m04LibraryLessonLinkAdded", { code: lessonCode })}
          onCreated={async (created) => {
            const result = await request(
              [{ versionId: created.versionId }],
              true,
            );
            if (result.ok) refresh();
            return result;
          }}
        />
      ) : null}

      <DocumentPicker
        open={picking}
        onOpenChange={setPicking}
        multiple
        includeLinks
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
