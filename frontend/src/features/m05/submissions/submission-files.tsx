"use client";

import { useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { ExternalLink, FileText, Trash2 } from "lucide-react";
import type { FormatGroup } from "@qllh/domain";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { FilePreview } from "@/features/m04/shared/file-preview";
import { useUploadReason } from "@/features/m04/shared/upload-reason";
import { formatBytes } from "@/lib/format";
import { memberFileHref } from "../shared/links";
import { isCheckingFile } from "./submission-view";
import type { StudentAttempt } from "./submissions-api";

export function SubmissionFileLink({
  membershipId,
  assetId,
  name,
  group,
  bytes,
}: {
  membershipId: string;
  assetId: string;
  name: string;
  group: FormatGroup | null;
  bytes?: number | null;
}) {
  const locale = useLocale();
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const fileHref = memberFileHref(membershipId, assetId);
  const label = (
    <>
      <FileText aria-hidden className="text-primary" />
      <span className="min-w-0 flex-1 wrap-anywhere whitespace-normal">
        {name}
      </span>
      {bytes != null ? (
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatBytes(bytes, locale)}
        </span>
      ) : null}
    </>
  );
  const style =
    "h-auto min-h-11 w-full justify-start overflow-hidden px-2 py-2 text-left whitespace-normal";
  // Route tệp M05 có X-Frame-Options DENY. PDF mở bằng viewer của trình duyệt.
  if (group === "PDF")
    return (
      <a
        className={cn(buttonVariants({ variant: "ghost" }), style)}
        href={fileHref}
        target="_blank"
        rel="noopener noreferrer"
      >
        {label}
        <ExternalLink aria-hidden className="size-4 shrink-0" />
      </a>
    );

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className={style}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      {open ? (
        <FilePreview
          open
          onOpenChange={setOpen}
          name={name}
          group={group}
          src={fileHref}
          downloadHref={memberFileHref(membershipId, assetId, true)}
          description={t("m05SubmissionsDownloadWarning")}
        />
      ) : null}
    </>
  );
}

export function SubmissionFiles({
  files,
  membershipId,
  onRemove,
  disabled,
}: {
  files: StudentAttempt["files"];
  membershipId: string;
  onRemove?: (assetId: string) => unknown;
  disabled?: boolean;
}) {
  const t = useTranslations();
  const reason = useUploadReason();
  if (!files.length) return null;
  return (
    <ul className="grid divide-y rounded-xl border">
      {files.map((file) => {
        const name = file.name ?? file.extension.toUpperCase();
        const pending = isCheckingFile(file.status);
        return (
          <li
            key={file.assetId}
            className="flex min-w-0 items-center gap-1 px-1.5"
          >
            <div className="min-w-0 flex-1">
              {file.status === "READY" ? (
                <SubmissionFileLink
                  membershipId={membershipId}
                  assetId={file.assetId}
                  name={name}
                  group={file.formatGroup}
                  bytes={file.bytes}
                />
              ) : (
                <div className="grid gap-0.5 px-2 py-2 text-sm">
                  <span className="font-medium wrap-anywhere">{name}</span>
                  <span
                    className={
                      pending
                        ? "text-xs text-muted-foreground"
                        : "text-xs text-destructive"
                    }
                  >
                    {pending
                      ? t("m05SubmissionsFileWaiting")
                      : file.rejectionCode
                        ? reason(file.rejectionCode)
                        : t("m05SubmissionsFileMissing")}
                  </span>
                </div>
              )}
            </div>
            {onRemove && (!pending || file.status === "PENDING") ? (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-11 shrink-0"
                disabled={disabled}
                aria-label={t("m05SubmissionsRemoveFile", { name })}
                onClick={() => void onRemove(file.assetId)}
              >
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
