import { MascotLoader } from "@/features/mascot";

/** Chuyển trang bên trong cổng: khung vẫn đứng yên, chỉ vùng nội dung chờ. */
export default function ShellLoading() {
  return <MascotLoader active layout="block" />;
}
