"use client";

import { PortalError } from "@/features/portals/shared/portal-error";

/** Lỗi trong cổng: giữ khung cổng, chỉ vùng nội dung báo lỗi. */
export default function ShellError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PortalError {...props} homeHref="/giaovien" />;
}
