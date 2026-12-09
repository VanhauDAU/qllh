"use client";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { MascotSize } from "../types";
import { Mascot } from "./Mascot";

export interface MascotEmptyStateProps {
  /** Key i18n tiêu đề, ví dụ "mascot.empty.classes". */
  messageKey: string;
  descriptionKey?: string;
  /** CTA thật do caller cung cấp theo quyền (ví dụ nút tạo lớp). */
  action?: ReactNode;
  /** "empty": dữ liệu thật rỗng; "thinking": tìm kiếm không có kết quả, 404. */
  variant?: "empty" | "thinking";
  size?: MascotSize | number;
  headingLevel?: 1 | 2 | 3;
  className?: string;
}

/** Chỉ dùng khi fetch thành công và dữ liệu thật rỗng — lỗi dùng MascotFeedback. */
export function MascotEmptyState({
  messageKey,
  descriptionKey,
  action,
  variant = "empty",
  size = "lg",
  headingLevel = 2,
  className,
}: MascotEmptyStateProps) {
  const t = useTranslations();
  const Heading = `h${headingLevel}` as const;
  return (
    <section className={["mascot-empty", className].filter(Boolean).join(" ")}>
      <Mascot state={variant} size={size} interactive />
      <Heading className="mascot-title">{t(messageKey)}</Heading>
      {descriptionKey && <p className="muted">{t(descriptionKey)}</p>}
      {action && <div className="mascot-action">{action}</div>}
    </section>
  );
}
