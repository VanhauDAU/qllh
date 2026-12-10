"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CloudUpload, Upload } from "lucide-react";
import type { M04UploadPurpose } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { acceptedExtensions } from "./format-meta";
import {
  UPLOAD_BATCH_MAX,
  useUploads,
  type EnqueueOptions,
} from "./upload-tray";

export type FileUploaderProps = {
  purpose: M04UploadPurpose;
  /** Ngữ cảnh gửi kèm (thư mục/tài liệu/nhật ký) theo hợp đồng `createUploadSchema`. */
  context?: EnqueueOptions["context"];
  /** Gọi cho từng tệp khi đã xác minh xong. */
  onReady?: EnqueueOptions["onReady"];
  multiple?: boolean;
  disabled?: boolean;
  /** Lý do khóa (đã dịch), hiện thay dòng hướng dẫn khi `disabled`. */
  disabledReason?: string;
  /** `compact`: chỉ một nút, dùng trong thanh hành động. */
  variant?: "zone" | "compact";
  /** Nhãn nút (mặc định "Chọn tệp"). */
  label?: string;
  className?: string;
};

/**
 * Chọn hoặc kéo thả tệp rồi đưa vào khay tải lên dùng chung. Tệp sai định dạng
 * hay quá lớn hiện lý do ngay trong khay, không gửi lên máy chủ.
 */
export function FileUploader({
  purpose,
  context,
  onReady,
  multiple = true,
  disabled = false,
  disabledReason,
  variant = "zone",
  label,
  className,
}: FileUploaderProps) {
  const t = useTranslations();
  const uploads = useUploads();
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [dragging, setDragging] = useState(false);
  const extensions = acceptedExtensions(purpose);
  const accept = extensions.join(",");

  function add(files: FileList | File[] | null) {
    if (disabled || !files || !files.length) return;
    const list = Array.from(files);
    uploads.enqueue(multiple ? list : list.slice(0, 1), {
      purpose,
      context,
      onReady,
    });
  }

  const picker = (
    <input
      ref={input}
      type="file"
      accept={accept}
      multiple={multiple}
      hidden
      tabIndex={-1}
      onChange={(event) => {
        add(event.target.files);
        event.target.value = "";
      }}
    />
  );

  const button = (
    <Button
      type="button"
      variant={variant === "zone" ? "outline" : "default"}
      className="min-h-11"
      disabled={disabled}
      aria-describedby={variant === "zone" ? hintId : undefined}
      onClick={() => input.current?.click()}
    >
      <Upload aria-hidden />
      {label ?? t("m04UploadPick")}
    </Button>
  );

  if (variant === "compact")
    return (
      <span className={className}>
        {button}
        {picker}
      </span>
    );

  return (
    <div
      className={cn(
        "grid justify-items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
        dragging ? "border-primary bg-accent/60" : "border-border bg-muted/30",
        disabled && "opacity-60",
        className,
      )}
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
        if (disabled) return;
        event.preventDefault();
        setDragging(false);
        add(event.dataTransfer.files);
      }}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-card text-primary shadow-xs ring-1 ring-foreground/5">
        <CloudUpload aria-hidden className="size-6" />
      </span>
      <div className="grid gap-1">
        <p className="font-medium">
          {dragging ? t("m04UploadDropActive") : t("m04UploadDropTitle")}
        </p>
        <p id={hintId} className="text-sm text-muted-foreground">
          {disabled && disabledReason
            ? disabledReason
            : t("m04UploadDropHint", { max: UPLOAD_BATCH_MAX })}
        </p>
      </div>
      {button}
      <p className="max-w-md text-xs text-muted-foreground">
        {t("m04UploadAccepted", {
          formats: extensions
            .map((extension) => extension.slice(1).toUpperCase())
            .join(", "),
        })}
      </p>
      {picker}
    </div>
  );
}
