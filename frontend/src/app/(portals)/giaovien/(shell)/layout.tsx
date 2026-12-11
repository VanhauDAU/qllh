import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { UploadTrayProvider } from "@/features/m04/shared/upload-tray";
import { LessonStartAlert } from "@/features/m03/attendance/lesson-start-alert";

/**
 * Khung cổng (sidebar, header) nằm ở layout để giữ nguyên khi chuyển trang:
 * chỉ vùng nội dung tải lại, trạng thái sidebar/menu không mất. Khay tải lên
 * M04 gắn ở đây để tệp vẫn tải tiếp khi chuyển trang trong cổng giáo viên;
 * hộp nhắc điểm danh lúc vào học cũng gắn ở đây để hiện trên mọi trang.
 */
export default function TeacherShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <UploadTrayProvider>
      <PortalFrame portal="teacher">{children}</PortalFrame>
      <LessonStartAlert />
    </UploadTrayProvider>
  );
}
