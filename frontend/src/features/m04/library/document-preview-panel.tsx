"use client";

import { useTranslations } from "next-intl";
import {
  Download,
  ExternalLink,
  Info,
  Link2,
  Loader2,
  Maximize2,
} from "lucide-react";
import {
  detectExternalProvider,
  isPreviewable,
  type FormatGroup,
} from "@qllh/domain";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { PreviewSurface } from "../shared/file-preview";
import { FormatTile, teacherVersionSrc, useVersionLine } from "./library-parts";
import type { DocumentRowView, VersionView } from "./types";

/**
 * Chiều cao khung theo loại nội dung: video/YouTube giữ tỉ lệ 16:9, tài liệu
 * nhiều trang cao gần hết màn hình, âm thanh chỉ cần một dải trình phát.
 */
function frameClass(group: FormatGroup | null, embed: boolean) {
  if (embed || group === "VIDEO") return "aspect-video bg-black";
  if (group === "AUDIO") return "h-36 bg-muted/40";
  if (group === "IMAGE" || group === "GIF")
    return "h-[min(65vh,36rem)] bg-muted/40";
  if (!group || !isPreviewable(group)) return "min-h-72";
  return "h-[min(72vh,48rem)] bg-background";
}

function hostOf(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

/**
 * Khung xem trước ngay trên tab Tổng quan (không cần bấm mới xem): YouTube/
 * Drive nhúng trình phát, ảnh hiện ảnh, PDF dùng trình xem của trình duyệt,
 * âm thanh/video có trình phát, Word/Excel/PowerPoint/CSV đọc lại trên trình
 * duyệt, loại khác là thẻ tệp có nút tải. Tệp đi qua route kiểm quyền của máy
 * chủ (`/api/m04/versions/{id}/file`), không lộ URL ký của kho.
 */
export function DocumentPreviewPanel({
  item,
  version,
  onFullscreen,
}: {
  item: Pick<DocumentRowView, "name" | "kind" | "status">;
  /** Phiên bản đang dùng; null khi tệp còn xử lý hoặc bị từ chối. */
  version: VersionView | null;
  onFullscreen: () => void;
}) {
  const t = useTranslations();
  const versionLine = useVersionLine();
  const isLink = version?.group === "LINK";
  const url = isLink ? version?.externalUrl : null;
  const external = url ? detectExternalProvider(url) : null;
  const group =
    version && version.group !== "LINK" ? (version.group as FormatGroup) : null;
  const embed = Boolean(external?.embedUrl);
  const downloadHref =
    version && !isLink ? teacherVersionSrc(version.id, true) : null;

  const actions = version ? (
    <div className="flex flex-wrap gap-2">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "min-h-9",
          )}
        >
          <ExternalLink aria-hidden />
          {external?.provider === "YOUTUBE"
            ? t("m04LibraryPreviewOpenYoutube")
            : t("m04LibraryOpenLink")}
        </a>
      ) : null}
      {downloadHref ? (
        <a
          href={downloadHref}
          download
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "min-h-9",
          )}
        >
          <Download aria-hidden />
          {t("m04PreviewDownload")}
        </a>
      ) : null}
      {embed || (group && isPreviewable(group)) ? (
        <Button
          variant="ghost"
          size="sm"
          className="min-h-9"
          onClick={onFullscreen}
        >
          <Maximize2 aria-hidden />
          <span className="hidden sm:inline">
            {t("m04LibraryPreviewFullscreen")}
          </span>
          <span className="sr-only sm:hidden">
            {t("m04LibraryPreviewFullscreen")}
          </span>
        </Button>
      ) : null}
    </div>
  ) : null;

  let body: React.ReactNode;
  if (!version) {
    const processing = item.status === "PROCESSING";
    body = (
      <div className="flex min-h-72 flex-col items-center justify-center gap-3 p-6 text-center">
        {processing ? (
          <Loader2
            aria-hidden
            className="size-8 animate-spin text-muted-foreground motion-reduce:animate-none"
          />
        ) : (
          <FormatTile group={null} className="size-14 [&_svg]:size-7" />
        )}
        <p className="font-medium">
          {processing
            ? t("m04LibraryPreviewProcessing")
            : t("m04LibraryPreviewUnavailable")}
        </p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {processing
            ? t("m04LibraryPreviewProcessingHint")
            : t("m04LibraryPreviewUnavailableHint")}
        </p>
      </div>
    );
  } else if (url && !embed) {
    // Liên kết ngoài không phải YouTube/Drive: không nhúng domain lạ (8.8).
    body = (
      <div className="flex min-h-72 items-center justify-center p-6">
        <div className="grid w-full max-w-md justify-items-center gap-3 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Link2 aria-hidden className="size-7" />
          </span>
          <p className="font-medium">{hostOf(url)}</p>
          <p className="w-full truncate text-sm text-muted-foreground">{url}</p>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants(), "min-h-11 px-4")}
          >
            <ExternalLink aria-hidden />
            {t("m04LibraryOpenLink")}
          </a>
        </div>
      </div>
    );
  } else {
    body = (
      <div
        className={cn(
          "relative w-full overflow-auto",
          frameClass(group, embed),
        )}
      >
        <PreviewSurface
          name={item.name}
          group={group}
          src={isLink ? null : teacherVersionSrc(version.id)}
          embedUrl={external?.embedUrl ?? undefined}
          downloadHref={downloadHref}
        />
      </div>
    );
  }

  return (
    <section
      aria-label={t("m04LibraryPreview")}
      className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{t("m04LibraryPreview")}</h2>
          {version ? (
            <p className="truncate text-xs text-muted-foreground">
              {versionLine(version)}
            </p>
          ) : null}
        </div>
        {actions}
      </div>
      {body}
      {url ? (
        <p className="flex items-start gap-2 border-t bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
          <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {t("m04LibraryPreviewExternalNote")}
        </p>
      ) : null}
    </section>
  );
}
