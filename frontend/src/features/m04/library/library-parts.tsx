"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link2, Play } from "lucide-react";
import { detectExternalProvider, type FormatGroup } from "@qllh/domain";
import { cn } from "@qllh/ui/lib/utils";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { formatBytes } from "@/lib/format";
import { FilePreview } from "../shared/file-preview";
import { formatIcon } from "../shared/format-meta";
import type { LibraryGroup, ShareState, VersionView } from "./types";

/** Biểu tượng định dạng trong ô vuông (liên kết ngoài dùng biểu tượng xích). */
export function FormatTile({
  group,
  className,
}: {
  group: LibraryGroup | null;
  className?: string;
}) {
  const Icon =
    group === "LINK" ? Link2 : formatIcon(group as FormatGroup | null);
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

/** Ảnh bìa YouTube của một video (null với danh sách phát/liên kết khác). */
export function youtubeCover(url: string | null | undefined) {
  if (!url) return null;
  const { provider, embedUrl } = detectExternalProvider(url);
  const id =
    provider === "YOUTUBE"
      ? /\/embed\/([\w-]{6,20})$/.exec(embedUrl ?? "")?.[1]
      : null;
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

/**
 * Phần hình của thẻ tài liệu (dạng Thẻ): ảnh xem trước nếu có (`cover`, luôn
 * qua route kiểm quyền hoặc ảnh bìa YouTube), không thì biểu tượng định dạng.
 * Ảnh lỗi thì quay về biểu tượng thay vì hiện ảnh vỡ. `play` thêm nút phát
 * (video). Đặt trong khung `relative` có kích thước cố định.
 */
export function CardCover({
  cover,
  group,
  play = false,
}: {
  cover: string | null;
  group: LibraryGroup | null;
  play?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!cover || failed === cover)
    return (
      <FormatTile
        group={group}
        className="size-14 rounded-2xl bg-background shadow-xs [&_svg]:size-7"
      />
    );
  return (
    <>
      <img
        src={cover}
        alt=""
        loading="lazy"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => setFailed(cover)}
        className="absolute inset-0 size-full object-cover"
      />
      {play ? (
        <span
          aria-hidden
          className="relative flex size-10 items-center justify-center rounded-full bg-black/60 text-white"
        >
          <Play className="size-4 fill-current" />
        </span>
      ) : null}
    </>
  );
}

/** Hình thẻ trong kho giáo viên: ảnh thu nhỏ do máy chủ tạo hoặc ảnh bìa YouTube. */
export function CardPreview({
  version,
  group,
}: {
  version: VersionView | null;
  group: LibraryGroup | null;
}) {
  if (version?.thumbAssetId)
    return (
      <CardCover
        cover={`/api/m04/files/${encodeURIComponent(version.thumbAssetId)}`}
        group={group}
      />
    );
  const cover = youtubeCover(version?.externalUrl);
  return <CardCover cover={cover} group={group} play={Boolean(cover)} />;
}

/** "PDF", "Liên kết"… */
export function useGroupLabel() {
  const t = useTranslations();
  return (group: LibraryGroup | null) =>
    group === "LINK"
      ? t("m04LibraryLink")
      : group
        ? t(`m04FormatGroup_${group}`)
        : t("m04LibraryUnknownFormat");
}

/** Dòng phụ "PDF · 2,4 MB · Phiên bản 3". */
export function useVersionLine() {
  const t = useTranslations();
  const locale = useLocale();
  const groupLabel = useGroupLabel();
  return (
    version: VersionView | null,
    options: { number?: boolean; bytes?: boolean } = {},
  ) => {
    if (!version) return "";
    return [
      groupLabel(version.group),
      options.bytes !== false &&
      version.bytes !== null &&
      version.group !== "LINK"
        ? formatBytes(version.bytes, locale)
        : null,
      options.number === false
        ? null
        : t("m04LibraryVersionNumber", { number: version.number }),
    ]
      .filter(Boolean)
      .join(" · ");
  };
}

const DOCUMENT_STATUS = {
  READY: "READY",
  PROCESSING: "PENDING",
  ERROR: "REJECTED",
} as const;

export function DocumentStatusBadge({
  status,
}: {
  status: "READY" | "PROCESSING" | "ERROR" | "TRASHED";
}) {
  const t = useTranslations();
  if (status === "TRASHED")
    return (
      <StatusBadge status="ARCHIVED" label={t("m04LibraryStatusTrashed")} />
    );
  return (
    <StatusBadge
      status={DOCUMENT_STATUS[status]}
      label={t(`m04LibraryStatus_${status}`)}
    />
  );
}

const SHARE_STATUS: Record<ShareState, string> = {
  ACTIVE: "ACTIVE",
  SCHEDULED: "OPEN",
  EXPIRED: "EXPIRED",
  REVOKED: "CANCELLED",
};

export function ShareStateBadge({ state }: { state: ShareState }) {
  const t = useTranslations();
  return (
    <StatusBadge
      status={SHARE_STATUS[state]}
      label={t(`m04LibraryShareState_${state}`)}
    />
  );
}

/** URL route tệp của phiên bản cho giáo viên (không phải URL ký). */
export function teacherVersionSrc(versionId: string, download = false) {
  return `/api/m04/versions/${encodeURIComponent(versionId)}/file${download ? "?download=1" : ""}`;
}

/** Mở xem trước một phiên bản (giáo viên). Trả về [mở, hộp thoại]. */
export function useVersionPreview() {
  const versionLine = useVersionLine();
  const [target, setTarget] = useState<{
    name: string;
    version: VersionView;
  } | null>(null);
  const version = target?.version;
  const dialog = version ? (
    <FilePreview
      open
      onOpenChange={(open) => (open ? undefined : setTarget(null))}
      name={target.name}
      group={version.group === "LINK" ? null : version.group}
      src={version.group === "LINK" ? null : teacherVersionSrc(version.id)}
      embedUrl={
        version.externalUrl
          ? detectExternalProvider(version.externalUrl).embedUrl
          : undefined
      }
      downloadHref={
        version.group === "LINK"
          ? version.externalUrl
          : teacherVersionSrc(version.id, true)
      }
      description={versionLine(version)}
    />
  ) : null;
  return {
    open: (name: string, version: VersionView) => {
      if (version.group === "LINK" && version.externalUrl) {
        const { embedUrl } = detectExternalProvider(version.externalUrl);
        if (!embedUrl) {
          window.open(version.externalUrl, "_blank", "noopener,noreferrer");
          return;
        }
      }
      setTarget({ name, version });
    },
    dialog,
  };
}

export { LIBRARY_BASE, documentHref } from "./paths";
