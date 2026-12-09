"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest } from "@/lib/api-client";

/**
 * Ảnh private (media pipeline M01): chỉ xin signed URL ngắn hạn khi khung ảnh
 * sắp vào màn hình (lazy), hiện khung chờ nhấp nháy tới khi ảnh tải xong, lỗi
 * hoặc hết quyền thì hiện `fallback`. URL có thể truyền sẵn (ảnh vừa chọn).
 */
export function MediaImage({
  assetId,
  src,
  alt,
  className,
  imgClassName,
  fallback,
  children,
}: {
  assetId?: string | null;
  /** URL có sẵn (ví dụ `blob:` xem trước ảnh vừa chọn) thay cho assetId. */
  src?: string | null;
  alt: string;
  className?: string;
  imgClassName?: string;
  fallback?: ReactNode;
  /** Lớp phủ (trạng thái, nút) đặt trên ảnh. */
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [signed, setSigned] = useState<{ id: string; url: string } | null>(
    null,
  );
  const [failedId, setFailedId] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  useEffect(() => {
    const node = box.current;
    if (!node || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (src || !assetId || !visible || signed?.id === assetId) return;
    let cancelled = false;
    void apiRequest<{ downloadUrl: string }>(
      `/api/m01/media/${encodeURIComponent(assetId)}`,
    ).then((result) => {
      if (cancelled) return;
      if (result.ok) setSigned({ id: assetId, url: result.data.downloadUrl });
      else setFailedId(assetId);
    });
    return () => {
      cancelled = true;
    };
  }, [assetId, src, visible, signed?.id]);

  const url = src ?? (signed && signed.id === assetId ? signed.url : null);
  const failed = !src && (!assetId || failedId === assetId);
  const loading = !failed && loadedUrl !== url;

  return (
    <div
      ref={box}
      className={cn("relative overflow-hidden bg-muted", className)}
      aria-busy={loading || undefined}
    >
      {loading ? (
        <div
          aria-hidden
          className="absolute inset-0 animate-pulse bg-linear-to-r from-muted via-foreground/5 to-muted motion-reduce:animate-none"
        />
      ) : null}
      {failed ? (
        fallback
      ) : url ? (
        // Ảnh qua signed URL ngắn hạn của kho private, không đi qua next/image.
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadedUrl(url)}
          onError={() => {
            if (src) setLoadedUrl(url);
            else setFailedId(assetId ?? null);
          }}
          className={cn(
            "size-full object-cover transition-opacity duration-300 motion-reduce:transition-none",
            loading ? "opacity-0" : "opacity-100",
            imgClassName,
          )}
        />
      ) : null}
      {children}
    </div>
  );
}
