"use client";
import type { ReactNode } from "react";
import type { MascotSize } from "../types";
import { Mascot } from "./Mascot";

export type MascotNoticeVariant = "error" | "coming" | "empty" | "thinking";

const VARIANT_STATE = {
  error: "error",
  coming: "thinking",
  empty: "empty",
  thinking: "thinking",
} as const;

export interface MascotNoticeProps {
  variant: MascotNoticeVariant;
  /** Văn bản đã dịch sẵn (caller tự gọi `t`). */
  title: ReactNode;
  description?: ReactNode;
  /** Nút thật do caller cung cấp (thử lại, tạo mới…). */
  action?: ReactNode;
  size?: MascotSize | number;
  /** "compact" cho ô nhỏ trong lưới, "page" cho vùng chính của trang. */
  density?: "page" | "compact";
  headingLevel?: 2 | 3;
  className?: string;
}

/**
 * Khối thông báo có Pinky cho lỗi tải, tính năng sắp ra mắt, dữ liệu rỗng.
 * Khác `MascotEmptyState`: nhận văn bản đã dịch thay vì key, dùng được với mọi
 * namespace i18n. Lỗi có role=alert để trình đọc màn hình báo ngay.
 */
export function MascotNotice({
  variant,
  title,
  description,
  action,
  size,
  density = "page",
  headingLevel = 2,
  className,
}: MascotNoticeProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      className={["mascot-notice", className].filter(Boolean).join(" ")}
      data-variant={variant}
      data-density={density}
      data-mascot-area=""
      role={variant === "error" ? "alert" : undefined}
    >
      <Mascot
        state={VARIANT_STATE[variant]}
        size={size ?? (density === "compact" ? "md" : "lg")}
        interactive
      />
      <Heading className="mascot-title">{title}</Heading>
      {description && <p className="mascot-desc">{description}</p>}
      {action && <div className="mascot-action">{action}</div>}
    </section>
  );
}
