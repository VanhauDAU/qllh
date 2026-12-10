"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@qllh/ui/lib/utils";
import { useApiQuery } from "@/lib/api-query";

/**
 * Signed URL tải ảnh sống 60 giây (backend M01). Giữ lại tối đa 25 giây trong
 * cache (giữ mới + chờ dọn ≤ 50 giây, còn hạn khi trình duyệt tải): quay lại
 * trang dùng đúng URL cũ nên ảnh lấy từ bộ nhớ trình duyệt, không tải lại.
 */
const SIGNED_URL_CACHE_MS = 25_000;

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

  const signed = useApiQuery<{ downloadUrl: string }>(
    !src && assetId ? `/api/m01/media/${encodeURIComponent(assetId)}` : null,
    { enabled: visible, cacheMs: SIGNED_URL_CACHE_MS },
  );

  const url = src ?? signed.data?.downloadUrl ?? null;
  const failed = !src && (!assetId || signed.isError || failedId === assetId);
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
