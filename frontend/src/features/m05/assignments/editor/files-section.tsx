"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  FolderOpen,
  MoreHorizontal,
  Paperclip,
  Upload,
  X,
} from "lucide-react";
import { fileExtension } from "@qllh/domain";
import { assignmentFileProblem } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import {
  DocumentPicker,
  type PickedVersion,
} from "@/features/m04/library/document-picker";
import {
  DocumentStatusBadge,
  FormatTile,
  useVersionLine,
  useVersionPreview,
} from "@/features/m04/library/library-parts";
import { acceptedExtensions } from "@/features/m04/shared/format-meta";
import { useUploads } from "@/features/m04/shared/upload-tray";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { formatBytes } from "@/lib/format";
import {
  ASSIGNMENTS_API,
  type AssignmentEditorView,
  type AssignmentFileView,
} from "../types";

/** Dòng tệp tạm cho tới khi máy chủ trả thông tin đầy đủ sau lần lưu. */
export function pendingFile(
  picked: Pick<PickedVersion, "versionId" | "documentId" | "name" | "bytes"> & {
    group: PickedVersion["group"] | null;
  },
): AssignmentFileView {
  return {
    versionId: picked.versionId,
    documentId: picked.documentId,
    documentCode: "",
    name: picked.name,
    caption: "",
    fileState: "READY",
    bytes: picked.bytes,
    outdated: false,
    version: {
      id: picked.versionId,
      number: 1,
      state: "READY",
      group: picked.group,
      bytes: picked.bytes,
      assetId: null,
      thumbAssetId: null,
      extension: null,
      externalUrl: null,
      externalProvider: null,
      rejectionCode: null,
      changeNote: null,
      createdAt: "",
    },
  } as AssignmentFileView;
}

/**
 * Tệp đính kèm của đề: chọn từ kho hoặc tải từ máy (tệp vào kho trước, rồi mới
 * gắn). Luôn nói rõ đã dùng bao nhiêu tệp và dung lượng.
 */
export function FilesSection({
  files,
  limits,
  onAdd,
  onRemove,
  onMove,
}: {
  files: AssignmentFileView[];
  limits: AssignmentEditorView["limits"];
  /** Trả về các tệp được nhận (bỏ tệp đã gắn). */
  onAdd: (files: AssignmentFileView[]) => void;
  onRemove: (versionId: string) => void;
  onMove: (versionId: string, step: -1 | 1) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const uploads = useUploads();
  const versionLine = useVersionLine();
  const preview = useVersionPreview();
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const used = files.reduce((sum, file) => sum + (file.bytes ?? 0), 0);
  const room = limits.maxFiles - files.length;
  const problem = assignmentFileProblem(files, limits);

  const refuse = (next: ReadonlyArray<{ bytes: number | null }>) => {
    const found = assignmentFileProblem([...files, ...next], limits);
    if (!found) return false;
    toast.error(
      found.kind === "FILES"
        ? t("m05AssignmentsFileMax", { max: found.limit })
        : t(
            found.kind === "FILE_BYTES"
              ? "m05AssignmentsFileTooLarge"
              : "m05AssignmentsFilesTooLarge",
            { size: formatBytes(found.limit, locale) },
          ),
    );
    return true;
  };

  function pick(picked: PickedVersion[]) {
    const known = new Set(files.map((file) => file.versionId));
    const added = picked.filter((item) => !known.has(item.versionId));
    if (!added.length || refuse(added)) return;
    onAdd(added.map(pendingFile));
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    const chosen = Array.from(list);
    if (refuse(chosen.map((file) => ({ bytes: file.size })))) return;
    setBusy(true);
    // Tệp từ máy vào thư mục "Bài tập" của kho; trùng tên thì lưu tên gợi ý.
    const [target, check] = await Promise.all([
      folder.current
        ? { ok: true as const, data: { folderId: folder.current } }
        : apiRequest<{ folderId: string }>(`${ASSIGNMENTS_API}/upload-folder`, {
            method: "POST",
            body: {},
          }),
      apiRequest<{
        conflicts: { fileName: string; suggestion: string }[];
      }>("/api/m04/documents/name-check", {
        body: { names: chosen.map((file) => file.name) },
      }),
    ]);
    setBusy(false);
    if (!target.ok) return void toast.error(errorText(target.code));
    if (!check.ok) return void toast.error(errorText(check.code));
    folder.current = target.data.folderId;
    const rename = new Map(
      check.data.conflicts.map((item) => [item.fileName, item.suggestion]),
    );
    uploads.enqueue(
      chosen.map((file) => {
        const suggestion = rename.get(file.name);
        const extension = fileExtension(file.name);
        return suggestion
          ? new File(
              [file],
              `${suggestion}${extension ? `.${extension}` : ""}`,
              { type: file.type },
            )
          : file;
      }),
      {
        purpose: "DOCUMENT_FILE",
        context: { folderId: target.data.folderId },
        onReady: (result, file) => {
          if (!result.versionId || !result.documentId) return;
          onAdd([
            pendingFile({
              versionId: result.versionId,
              documentId: result.documentId,
              name: file.name,
              bytes: result.bytes ?? file.size,
              group: null,
            }),
          ]);
        },
      },
    );
  }

  return (
    <section aria-labelledby="assignment-files" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="assignment-files"
            className="flex items-center gap-1.5 text-sm font-medium"
          >
            <Paperclip aria-hidden className="size-4 text-muted-foreground" />
            {t("m05AssignmentsFiles")}
          </h2>
          <p
            className={cn(
              "text-xs tabular-nums",
              problem ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {t("m05AssignmentsFileUsage", {
              count: files.length,
              max: limits.maxFiles,
              used: formatBytes(used, locale),
              total: formatBytes(limits.maxTotalBytes, locale),
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            multiple
            hidden
            tabIndex={-1}
            accept={acceptedExtensions("DOCUMENT_FILE").join(",")}
            onChange={(event) => {
              void upload(event.target.files);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={room <= 0}
            onClick={() => setPicking(true)}
          >
            <FolderOpen aria-hidden />
            {t("m05AssignmentsPickFile")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={room <= 0 || busy}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden />
            {t("m05AssignmentsUploadFile")}
          </Button>
        </div>
      </div>
      {files.length ? (
        <ul className="grid gap-2">
          {files.map((file, index) => (
            <li
              key={file.versionId}
              className="flex items-center gap-3 rounded-lg border p-2"
            >
              <FormatTile group={file.version.group} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium break-words">{file.name}</p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {versionLine(file.version, { number: false })}
                  {file.fileState === "READY" ? null : (
                    <DocumentStatusBadge status={file.fileState} />
                  )}
                  {file.outdated ? (
                    <span className="text-amber-700 dark:text-amber-300">
                      {t("m05AssignmentsFileOutdated")}
                    </span>
                  ) : null}
                </p>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      aria-label={t("m05AssignmentsFileMenu", {
                        name: file.name,
                      })}
                    />
                  }
                >
                  <MoreHorizontal aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem
                    disabled={file.fileState !== "READY"}
                    onClick={() => preview.open(file.name, file.version)}
                  >
                    <Eye aria-hidden />
                    {t("m05AssignmentsView")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === 0}
                    onClick={() => onMove(file.versionId, -1)}
                  >
                    <ArrowUp aria-hidden />
                    {t("m05AssignmentsMoveUp")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={index === files.length - 1}
                    onClick={() => onMove(file.versionId, 1)}
                  >
                    <ArrowDown aria-hidden />
                    {t("m05AssignmentsMoveDown")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onRemove(file.versionId)}>
                    <X aria-hidden />
                    {t("m05AssignmentsFileRemove")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      ) : null}
      <DocumentPicker
        open={picking}
        onOpenChange={setPicking}
        multiple
        onPick={pick}
      />
      {preview.dialog}
    </section>
  );
}
