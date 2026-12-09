import { PortalFrame } from "@/features/portals/layout/portal-frame";

/**
 * Khung cổng (sidebar, header) nằm ở layout để giữ nguyên khi chuyển trang:
 * chỉ vùng nội dung tải lại, trạng thái sidebar/menu không mất.
 */
export default function TeacherShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <PortalFrame portal="teacher">{children}</PortalFrame>;
}
