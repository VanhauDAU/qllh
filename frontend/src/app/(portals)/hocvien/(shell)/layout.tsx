import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { UploadTrayProvider } from "@/features/m04/shared/upload-tray";

/**
 * Khung cổng (sidebar, header) nằm ở layout để giữ nguyên khi chuyển trang:
 * chỉ vùng nội dung tải lại, trạng thái sidebar/menu không mất. Khay tải lên
 * gắn ở đây để tệp bài nộp (M05) vẫn tải tiếp khi học viên chuyển trang.
 */
export default function StudentShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <UploadTrayProvider>
      <PortalFrame portal="student">{children}</PortalFrame>
    </UploadTrayProvider>
  );
}
