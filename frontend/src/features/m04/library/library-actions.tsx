"use client";

import { useCallback, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FolderPlus, Link2, Plus, Upload } from "lucide-react";
import { fileExtension } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText, type ApiResult } from "@/lib/api-client";
import { acceptedExtensions } from "../shared/format-meta";
import { UPLOAD_BATCH_MAX, useUploads } from "../shared/upload-tray";
import { FolderDialogs } from "./folder-tree";
import type { FolderView } from "./types";

type Conflict = {
  fileName: string;
  documentId: string;
  code: string;
  name: string;
  kind: "FILE" | "LINK";
  suggestion: string;
};
type Choice = "version" | "rename" | "skip";

/**
 * Tải tệp vào kho với hỏi trùng tên (`DOCUMENT-016`): "Tạo phiên bản mới của
 * …" / "Lưu thành tên khác" / "Bỏ qua tệp này", kèm "Áp dụng cho các tệp trùng
 * còn lại". Không bao giờ ghi đè.
 */
export function useLibraryUpload(folderId: string) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const uploads = useUploads();
  const [queue, setQueue] = useState<{ file: File; conflict: Conflict }[]>([]);
  const [applyAll, setApplyAll] = useState(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshSoon = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => router.refresh(), 1500);
  }, [router]);

  const send = useCallback(
    (files: File[], context: { folderId?: string; documentId?: string }) => {
      if (!files.length) return;
      uploads.enqueue(files, {
        purpose: "DOCUMENT_FILE",
        context,
        onReady: () => router.refresh(),
      });
      refreshSoon();
    },
    [router, uploads, refreshSoon],
  );

  const resolve = useCallback(
    (item: { file: File; conflict: Conflict }, choice: Choice) => {
      if (choice === "version")
        send([item.file], { documentId: item.conflict.documentId });
      if (choice === "rename") {
        const extension = fileExtension(item.file.name);
        const renamed = new File(
          [item.file],
          `${item.conflict.suggestion}${extension ? `.${extension}` : ""}`,
          { type: item.file.type },
        );
        send([renamed], { folderId });
      }
    },
    [send, folderId],
  );

  const add = useCallback(
    async (input: FileList | File[] | null) => {
      if (!input?.length) return;
      const files = Array.from(input).slice(0, UPLOAD_BATCH_MAX);
      if (input.length > UPLOAD_BATCH_MAX)
        toast.warning(
          t("m04UploadBatchLimit", {
            max: UPLOAD_BATCH_MAX,
            count: input.length - UPLOAD_BATCH_MAX,
          }),
        );
      const check = await apiRequest<{ conflicts: Conflict[] }>(
        "/api/m04/documents/name-check",
        { body: { folderId, names: files.map((file) => file.name) } },
      );
      if (!check.ok) {
        toast.error(errorText(check.code));
        return;
      }
      const byName = new Map(
        check.data.conflicts.map((conflict) => [conflict.fileName, conflict]),
      );
      send(
        files.filter((file) => !byName.has(file.name)),
        { folderId },
      );
      setApplyAll(false);
      setQueue(
        files
          .filter((file) => byName.has(file.name))
          .map((file) => ({ file, conflict: byName.get(file.name)! })),
      );
    },
    [folderId, send, t, errorText],
  );

  const current = queue[0];
  const choose = (choice: Choice) => {
    if (!current) return;
    if (applyAll) {
      for (const item of queue)
        resolve(
          item,
          choice === "version" && item.conflict.kind === "LINK"
            ? "rename"
            : choice,
        );
      setQueue([]);
      return;
    }
    resolve(current, choice);
    setQueue((rest) => rest.slice(1));
  };

  const dialog = current ? (
    <Dialog open onOpenChange={(open) => (open ? undefined : setQueue([]))}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="gap-4 p-5 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t("m04LibraryConflictTitle")}</DialogTitle>
          <DialogDescription>
            {t("m04LibraryConflictText", {
              file: current.file.name,
              name: current.conflict.name,
              code: current.conflict.code,
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Button
            className="min-h-11 justify-start"
            disabled={current.conflict.kind === "LINK"}
            onClick={() => choose("version")}
          >
            {t("m04LibraryConflictVersion", { name: current.conflict.name })}
          </Button>
          <Button
            variant="outline"
            className="min-h-11 justify-start"
            onClick={() => choose("rename")}
          >
            {t("m04LibraryConflictRename", {
              name: current.conflict.suggestion,
            })}
          </Button>
          <Button
            variant="ghost"
            className="min-h-11 justify-start"
            onClick={() => choose("skip")}
          >
            {t("m04LibraryConflictSkip")}
          </Button>
        </div>
        {queue.length > 1 ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={applyAll}
              onChange={(event) => setApplyAll(event.target.checked)}
            />
            {t("m04LibraryConflictApplyAll", { count: queue.length - 1 })}
          </label>
        ) : null}
        <DialogFooter className="-mx-5 -mb-5 px-5 text-xs text-muted-foreground sm:justify-start">
          {t("m04LibraryConflictNever")}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ) : null;

  return { add, dialog };
}

/**
 * Nút "Mới" kiểu Google Drive ở đầu trang Kho: một nút duy nhất mở menu tạo
 * mới vào thư mục đang mở — Thư mục mới, Tải tệp lên, Thêm liên kết.
 */
export function LibraryActions({
  folderId,
  folders,
  readOnly,
}: {
  folderId: string;
  folders: FolderView[];
  readOnly: boolean;
}) {
  const t = useTranslations();
  const input = useRef<HTMLInputElement>(null);
  const upload = useLibraryUpload(folderId);
  const [linkOpen, setLinkOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const here = folders.find((folder) => folder.id === folderId);
  const hereName = !here || here.isRoot ? t("m04LibraryAll") : here.name;
  const item = (
    icon: React.ReactNode,
    label: string,
    hint: string,
    onClick: () => void,
  ) => (
    <DropdownMenuItem
      onClick={onClick}
      className="min-h-11 gap-3 [&_svg:not([class*='size-'])]:size-5"
    >
      {icon}
      <span className="grid min-w-0">
        <span>{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </DropdownMenuItem>
  );
  return (
    <div className="flex flex-wrap gap-2">
      <input
        ref={input}
        type="file"
        multiple
        hidden
        tabIndex={-1}
        accept={acceptedExtensions("DOCUMENT_FILE").join(",")}
        onChange={(event) => {
          void upload.add(event.target.files);
          event.target.value = "";
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={readOnly}
          render={
            <Button
              variant="outline"
              className="h-12 gap-3 rounded-2xl bg-card pr-5 pl-4 text-sm font-medium shadow-sm hover:bg-muted hover:shadow-md data-popup-open:bg-muted dark:bg-card dark:hover:bg-muted"
            />
          }
        >
          <Plus aria-hidden className="size-5" />
          {t("m04LibraryNew")}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-80">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate font-normal">
              {t("m04LibraryNewInto", { name: hereName })}
            </DropdownMenuLabel>
            {item(
              <FolderPlus />,
              t("m04LibraryNewFolder"),
              t("m04LibraryNewFolderHint"),
              () => setFolderOpen(true),
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {item(
            <Upload />,
            t("m04LibraryUploadFiles"),
            t("m04LibraryUploadFilesHint"),
            () => input.current?.click(),
          )}
          {item(
            <Link2 />,
            t("m04LibraryAddLink"),
            t("m04LibraryAddLinkHint"),
            () => setLinkOpen(true),
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {upload.dialog}
      <LinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        folderId={folderId}
      />
      <FolderDialogs
        dialog={folderOpen ? { kind: "create", parentId: folderId } : null}
        onClose={() => setFolderOpen(false)}
        folders={folders}
      />
    </div>
  );
}

/** Vùng thả tệp phủ danh sách (kéo tệp từ máy vào thư mục đang mở). */
export function LibraryDropZone({
  folderId,
  disabled,
  children,
}: {
  folderId: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const upload = useLibraryUpload(folderId);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className="relative"
      onDragEnter={(event) => {
        if (disabled || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (disabled || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(event) => {
        if (disabled || !event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        void upload.add(event.dataTransfer.files);
      }}
    >
      {children}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-accent/80 text-sm font-medium text-accent-foreground transition-opacity",
          dragging ? "opacity-100" : "opacity-0",
        )}
      >
        {t("m04UploadDropActive")}
      </div>
      {upload.dialog}
    </div>
  );
}

/** Thêm liên kết ngoài (https) hoặc phiên bản liên kết mới. */
export function LinkDialog({
  open,
  onOpenChange,
  folderId,
  documentId,
  description,
  successText,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId?: string;
  /** Có: thêm phiên bản liên kết mới cho tài liệu này (đổi URL). */
  documentId?: string;
  description?: React.ReactNode;
  successText?: React.ReactNode;
  /**
   * Việc tiếp theo sau khi tạo tài liệu liên kết (ví dụ gắn vào buổi); lỗi của
   * nó hiện ngay trong hộp thoại.
   */
  onCreated?: (created: {
    id: string;
    versionId: string;
  }) => Promise<ApiResult>;
}) {
  const t = useTranslations();
  const urlId = useId();
  const nameId = useId();
  const noteId = useId();
  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        documentId ? t("m04LibraryLinkVersionTitle") : t("m04LibraryAddLink")
      }
      successText={
        successText ??
        (documentId
          ? t("m04LibraryLinkVersionAdded")
          : t("m04LibraryLinkAdded"))
      }
      description={description ?? t("m04LibraryLinkHint")}
      submitLabel={
        documentId
          ? t("m04LibraryLinkVersionSubmit")
          : t("m04LibraryAddLinkSubmit")
      }
      reason={false}
      onSubmit={(form) =>
        documentId
          ? apiRequest(`/api/m04/documents/${documentId}/versions`, {
              body: {
                url: String(form.get("url") ?? ""),
                changeNote: String(form.get("changeNote") ?? "") || null,
              },
            })
          : apiRequest<{ id: string; versionId: string }>(
              "/api/m04/documents",
              {
                body: {
                  folderId,
                  url: String(form.get("url") ?? ""),
                  name: String(form.get("name") ?? "") || undefined,
                },
              },
            ).then((result) =>
              result.ok && onCreated ? onCreated(result.data) : result,
            )
      }
    >
      <Field>
        <FieldLabel htmlFor={urlId}>{t("m04LibraryLinkUrl")}</FieldLabel>
        <Input
          id={urlId}
          name="url"
          type="url"
          required
          maxLength={2048}
          placeholder="https://"
          pattern="https://.*"
        />
        <FieldDescription>{t("m04LibraryLinkUrlHint")}</FieldDescription>
      </Field>
      {documentId ? (
        <Field>
          <FieldLabel htmlFor={noteId}>{t("m04LibraryChangeNote")}</FieldLabel>
          <Textarea id={noteId} name="changeNote" rows={2} maxLength={1000} />
        </Field>
      ) : (
        <Field>
          <FieldLabel htmlFor={nameId}>{t("m04LibraryLinkName")}</FieldLabel>
          <Input id={nameId} name="name" maxLength={200} />
        </Field>
      )}
    </ActionDialog>
  );
}
