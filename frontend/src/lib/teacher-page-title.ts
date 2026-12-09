import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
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
): Promise<Metadata> {
  const fallback = await translateTitle(fallbackKey);
  const name = await getTeacherActor(await headers())
    .then(loadName)
    .catch(() => null);
  return { title: joinTitle(name, fallback) };
}
