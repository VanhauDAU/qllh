"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Download, ExternalLink, RotateCcw, X } from "lucide-react";
import { isPreviewable, type FormatGroup } from "@qllh/domain";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { formatIcon } from "./format-meta";
import {
  classifyPreviewError,
  fetchPreview,
  probePreviewSource,
  readPreviewBody,
  type PreviewFailure,
} from "./preview-failure";

/** Chỉ nhúng hai nguồn đã kiểm soát (thiết kế 8.8); URL khác không nhúng. */
const EMBED_HOSTS = new Set(["www.youtube-nocookie.com", "drive.google.com"]);

export function safeEmbedUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && EMBED_HOSTS.has(url.hostname)
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** Bộ đọc Office/CSV chỉ tải khi mở loại tệp này (giữ gói JS trang nhỏ). */
const OfficePreview = dynamic(
  () =>
    import("./office/office-preview").then((module) => module.OfficePreview),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-3 p-6" aria-busy>
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    ),
  },
);

function isOfficeGroup(
  group: FormatGroup,
): group is "WORD" | "EXCEL" | "POWERPOINT" | "CSV" {
  return (
    group === "WORD" ||
    group === "EXCEL" ||
    group === "POWERPOINT" ||
    group === "CSV"
  );
}

/** Giới hạn ký tự hiện cho TXT; phần còn lại tải xuống để xem. */
const TEXT_PREVIEW_CHARS = 200_000;

export type FilePreviewProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Tên hiển thị (tiêu đề chia sẻ hoặc tên tài liệu). */
  name: string;
  /** Nhóm định dạng; null cho liên kết ngoài nhúng. */
  group: FormatGroup | null;
  /** URL route tệp của máy chủ (`disposition=inline`), không phải URL ký. */
  src?: string | null;
  /** YouTube/Drive đã chuyển dạng nhúng (`detectExternalProvider`). */
  embedUrl?: string | null;
  /** Link tải xuống; bỏ trống khi không được phép tải. */
  downloadHref?: string | null;
  /** Dòng phụ dưới tên (ví dụ "PDF · 2,4 MB · Phiên bản 3"). */
  description?: React.ReactNode;
};

function TextPreview({
  src,
  onError,
}: {
  src: string;
  onError: (failure: PreviewFailure) => void;
}) {
  const t = useTranslations();
  const [state, setState] = useState<{
    src: string;
    text: string;
    truncated: boolean;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchPreview(src, controller.signal)
      .then(async (response) => {
        const text = await readPreviewBody(() => response.text());
        setState({
          src,
          text: text.slice(0, TEXT_PREVIEW_CHARS),
          truncated: text.length > TEXT_PREVIEW_CHARS,
        });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) onError(classifyPreviewError(error));
      });
    return () => controller.abort();
  }, [src, onError]);

  if (!state || state.src !== src)
    return (
      <div className="grid gap-2 p-4" aria-busy>
        <span className="sr-only">{t("m04PreviewLoading")}</span>
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    );
  return (
    <div className="grid h-full grid-rows-[auto_1fr]">
      {state.truncated ? (
        <p className="border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground">
          {t("m04PreviewTextTruncated")}
        </p>
      ) : (
        <span />
      )}
      <pre className="overflow-auto p-4 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap">
        {state.text}
      </pre>
    </div>
  );
}

function DownloadCard({
  group,
  downloadHref,
}: {
  group: FormatGroup | null;
  downloadHref?: string | null;
}) {
  const t = useTranslations();
  const Icon = formatIcon(group);
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="grid max-w-sm justify-items-center gap-3 rounded-xl border bg-card p-6 text-center shadow-xs">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
          <Icon aria-hidden className="size-7" />
        </span>
        <p className="font-medium">
          {t("m04PreviewNotSupported", {
            format: group ? t(`m04FormatGroup_${group}`) : "",
          })}
        </p>
        <p className="text-sm text-muted-foreground">
          {t("m04PreviewOpenWithApp")}
        </p>
        {downloadHref ? (
          <a
            href={downloadHref}
            download
            className={cn(buttonVariants(), "min-h-11 px-4")}
          >
            <Download aria-hidden />
            {t("m04PreviewDownloadToOpen")}
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("m04PreviewNoDownload")}
          </p>
        )}
      </div>
    </div>
  );
}

/** Tiêu đề + hướng dẫn cho từng nguyên nhân lỗi. */
const FAILURE_TEXT = {
  missing: ["m04PreviewMissingTitle", "m04PreviewMissingHint"],
  denied: ["m04PreviewDeniedTitle", "m04PreviewDeniedHint"],
  unreadable: ["m04PreviewUnreadableTitle", "m04PreviewUnreadableHint"],
  network: ["m04PreviewNetworkTitle", "m04PreviewNetworkHint"],
  server: ["m04PreviewServerTitle", "m04PreviewServerHint"],
} as const satisfies Record<PreviewFailure, readonly [string, string]>;

/** Thử lại chỉ có ích khi lỗi có thể tự hết (mạng, máy chủ, phiên đăng nhập). */
const RETRYABLE = new Set<PreviewFailure>(["network", "server", "denied"]);

function FailureNotice({
  failure,
  downloadHref,
  onRetry,
}: {
  failure: PreviewFailure;
  downloadHref?: string | null;
  onRetry: () => void;
}) {
  const t = useTranslations();
  const [title, hint] = FAILURE_TEXT[failure];
  let action: React.ReactNode = null;
  if (RETRYABLE.has(failure))
    action = (
      <Button variant="outline" className="min-h-11" onClick={onRetry}>
        <RotateCcw aria-hidden />
        {t("m04PreviewRetry")}
      </Button>
    );
  else if (failure === "unreadable" && downloadHref)
    action = (
      <a
        href={downloadHref}
        download
        className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-4")}
      >
        <Download aria-hidden />
        {t("m04PreviewDownloadToOpen")}
      </a>
    );
  return (
    <div className="flex h-full items-center justify-center p-4">
      <MascotNotice
        variant={failure === "missing" ? "empty" : "error"}
        density="compact"
        title={t(title)}
        description={t(hint)}
        action={action}
        className="max-w-md"
      />
    </div>
  );
}

/**
 * Phần thân xem trước (không khung): ảnh, PDF (trình xem của trình duyệt),
 * TXT, âm thanh/video (tua được), YouTube/Drive nhúng; Word/Excel/PowerPoint/
 * CSV đọc và vẽ lại ngay trên trình duyệt. Lấp đầy khung cha: dùng chung cho
 * hộp thoại và khung xem trước ngay trên trang chi tiết.
 */
export function PreviewSurface({
  name,
  group,
  src,
  embedUrl,
  downloadHref,
}: Omit<FilePreviewProps, "open" | "onOpenChange" | "description">) {
  const t = useTranslations();
  const [failure, setFailure] = useState<{
    key: string;
    kind: PreviewFailure;
  } | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const embed = safeEmbedUrl(embedUrl);
  const key = `${embed ?? src ?? ""}#${attempt}`;
  const failed = failure?.key === key ? failure.kind : null;
  const loaded = loadedKey === key;
  const markLoaded = () => setLoadedKey(key);
  const markFailed = useCallback(
    (kind: PreviewFailure) => setFailure({ key, kind }),
    [key],
  );
  // `<img>`/`<audio>`/`<video>` không cho biết mã HTTP: hỏi lại route rồi
  // mới báo. Bỏ kết quả nếu người dùng đã chuyển tệp hoặc bấm thử lại.
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  });
  const probeFailed = () => {
    if (!src) return;
    const probedKey = key;
    void probePreviewSource(src).then((kind) => {
      if (keyRef.current === probedKey) setFailure({ key: probedKey, kind });
    });
  };

  let body: React.ReactNode;
  if (failed) {
    body = (
      <FailureNotice
        failure={failed}
        downloadHref={downloadHref}
        onRetry={() => setAttempt((value) => value + 1)}
      />
    );
  } else if (embedUrl !== undefined && embedUrl !== null) {
    body = embed ? (
      <iframe
        key={key}
        src={embed}
        title={name}
        sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="size-full border-0 bg-black"
        onLoad={markLoaded}
      />
    ) : (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        {t("m04PreviewEmbedInvalid")}
      </div>
    );
  } else if (!group || !src || !isPreviewable(group)) {
    body = <DownloadCard group={group} downloadHref={downloadHref} />;
  } else if (isOfficeGroup(group)) {
    body = (
      <OfficePreview key={key} src={src} group={group} onError={markFailed} />
    );
  } else if (group === "IMAGE" || group === "GIF") {
    body = (
      <div className="relative flex h-full items-center justify-center bg-muted/40 p-2 sm:p-4">
        {!loaded ? <Skeleton className="absolute inset-4" aria-hidden /> : null}
        {/* Ảnh qua route tệp có kiểm quyền, không dùng next/image. */}
        <img
          key={key}
          src={src}
          alt={name}
          decoding="async"
          onLoad={markLoaded}
          onError={probeFailed}
          className={cn(
            "relative max-h-full max-w-full rounded-md object-contain transition-opacity motion-reduce:transition-none",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
    );
  } else if (group === "PDF") {
    body = (
      <div className="grid h-full grid-rows-[1fr_auto]">
        <iframe
          key={key}
          src={src}
          title={name}
          className="size-full border-0 bg-muted"
          onLoad={markLoaded}
        />
        <p className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/40 px-4 py-2 text-xs text-muted-foreground sm:hidden">
          {t("m04PreviewPdfHint")}
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "min-h-11",
            )}
          >
            <ExternalLink aria-hidden />
            {t("m04PreviewOpenNewTab")}
          </a>
        </p>
      </div>
    );
  } else if (group === "TEXT") {
    body = <TextPreview key={key} src={src} onError={markFailed} />;
  } else if (group === "AUDIO") {
    body = (
      <div className="flex h-full items-center justify-center p-6">
        <audio
          key={key}
          src={src}
          controls
          preload="metadata"
          onError={probeFailed}
          className="w-full max-w-xl"
        >
          <track kind="captions" />
        </audio>
      </div>
    );
  } else {
    body = (
      <div className="flex h-full items-center justify-center bg-black">
        <video
          key={key}
          src={src}
          controls
          playsInline
          preload="metadata"
          onError={probeFailed}
          className="max-h-full max-w-full"
        >
          <track kind="captions" />
        </video>
      </div>
    );
  }

  return body;
}

/**
 * Xem trước tệp trong hộp thoại (toàn màn hình trên điện thoại), thân là
 * `PreviewSurface`.
 */
export function FilePreview({
  open,
  onOpenChange,
  name,
  group,
  src,
  embedUrl,
  downloadHref,
  description,
}: FilePreviewProps) {
  const t = useTranslations();
  const Icon = formatIcon(group);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex flex-col gap-0 overflow-hidden p-0",
          // Điện thoại: toàn màn hình.
          "top-0 left-0 h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 rounded-none",
          // Máy tính: hộp thoại lớn giữa màn hình.
          "sm:top-1/2 sm:left-1/2 sm:h-[85dvh] sm:w-[min(64rem,calc(100%-2rem))] sm:max-w-none sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl",
        )}
      >
        <DialogHeader className="flex-row items-center gap-2 border-b py-1.5 pr-1.5 pl-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Icon aria-hidden className="size-4" />
          </span>
          <div className="grid min-w-0 flex-1 gap-0.5">
            <DialogTitle className="truncate leading-snug" title={name}>
              {name}
            </DialogTitle>
            {description ? (
              <DialogDescription className="truncate text-xs">
                {description}
              </DialogDescription>
            ) : null}
          </div>
          {downloadHref && !embedUrl && group && isPreviewable(group) ? (
            <a
              href={downloadHref}
              download
              className={cn(
                buttonVariants({ variant: "outline" }),
                "min-h-11 shrink-0 md:min-h-8",
              )}
            >
              <Download aria-hidden />
              <span className="hidden sm:inline">
                {t("m04PreviewDownload")}
              </span>
              <span className="sr-only sm:hidden">
                {t("m04PreviewDownload")}
              </span>
            </a>
          ) : null}
          <DialogClose
            render={
              <Button
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 md:size-9"
              />
            }
          >
            <X aria-hidden />
            <span className="sr-only">{t("modalClose")}</span>
          </DialogClose>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-auto">
          <PreviewSurface
            name={name}
            group={group}
            src={src}
            embedUrl={embedUrl}
            downloadHref={downloadHref}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
