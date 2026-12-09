"use client";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useDelayedLoading } from "../hooks/useDelayedLoading";
import type { MascotSize } from "../types";
import { Mascot } from "./Mascot";

export interface MascotLoaderProps {
  /** true khi tác vụ thật sự đang pending. */
  active: boolean;
  /** Key i18n, ví dụ "mascot.loading.schedule". */
  messageKey?: string;
  /** Văn bản đã dịch sẵn, ưu tiên hơn `messageKey`. */
  message?: ReactNode;
  size?: MascotSize | number;
  delayMs?: number;
  longAfterMs?: number;
  /** Chỉ truyền khi nghiệp vụ cho phép hủy. */
  onCancel?: () => void;
  /** "page": chiếm vùng nội dung chính khi cả trang đang tải lần đầu. */
  layout?: "block" | "inline" | "page";
  className?: string;
}

/**
 * Loader có mascot cho tác vụ dài/khởi tạo vùng lớn. Không dùng thay spinner nút
 * hay skeleton bảng. Không hiện nếu xong dưới `delayMs`; không có phần trăm giả.
 */
export function MascotLoader({
  active,
  messageKey = "mascot.loading.default",
  message,
  size = "lg",
  delayMs = 200,
  longAfterMs = 10_000,
  onCancel,
  layout = "block",
  className,
}: MascotLoaderProps) {
  const t = useTranslations();
  const phase = useDelayedLoading(active, { delayMs, longAfterMs });
  const visible = phase === "shown" || phase === "long";
  return (
    <div
      className={["mascot-loader", `mascot-${layout}`, className]
        .filter(Boolean)
        .join(" ")}
      role="status"
      aria-live="polite"
      aria-busy={active}
      data-visible={visible || undefined}
    >
      {visible && (
        <>
          <Mascot state="loading" size={size} />
          <div className="mascot-copy">
            <p className="mascot-message">{message ?? t(messageKey)}</p>
            {phase === "long" && (
              <p className="mascot-hint muted">{t("mascot.loading.long")}</p>
            )}
            {phase === "long" && onCancel && (
              <button
                type="button"
                className="button button-ghost"
                onClick={onCancel}
              >
                {t("mascot.action.cancel")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
