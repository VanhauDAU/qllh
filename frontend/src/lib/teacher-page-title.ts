import type { Metadata } from "next";
import type { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getRequestActor } from "@/features/portals/shared/viewer";
import { joinTitle, translateTitle, type TitleKey } from "./page-metadata";

type TeacherActor = Awaited<ReturnType<typeof getTeacherActor>>;

/**
 * Trang chi tiết của giáo viên: "<tên đối tượng> · <nhãn danh sách>". Tên chỉ
 * lấy qua dịch vụ có kiểm quyền; chưa đăng nhập, sai vai trò, không có quyền
 * hoặc không tồn tại đều chỉ hiện nhãn chung, không lộ dữ liệu.
 */
export async function teacherEntityTitle(
  fallbackKey: TitleKey,
  loadName: (actor: TeacherActor) => Promise<string>,
  { appendFallback = true }: { appendFallback?: boolean } = {},
): Promise<Metadata> {
  const fallback = await translateTitle(fallbackKey);
  // Dùng actor đã cache của request (chung với layout/trang), chỉ nhận giáo viên.
  const name = await getRequestActor()
    .then((actor) => {
      if (actor.role !== "TEACHER") throw new Error("FORBIDDEN");
      return loadName(actor);
    })
    .catch(() => null);
  return { title: appendFallback || !name ? joinTitle(name, fallback) : name };
}
