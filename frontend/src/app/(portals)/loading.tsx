import { MascotLoader } from "@/features/mascot";

/** Chuyển trang trong mọi portal: Pinky nhún nhảy chờ dữ liệu máy chủ. */
export default function PortalLoading() {
  return <MascotLoader active layout="page" />;
}
