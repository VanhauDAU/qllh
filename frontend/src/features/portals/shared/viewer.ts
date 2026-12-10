import { cache } from "react";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { getM01Actor } from "@qllh/backend/m01";
import { resolvePortalAccess } from "@qllh/backend/portals/access";
import { DomainError, type Role } from "@qllh/domain";
import {
  createMediaDownloadUrl,
  getMemberBrandColor,
  getOwnProfile,
  getTeacherWorkspace,
} from "@qllh/services";
import { DEFAULT_TIMEZONE } from "@/lib/format";

/**
 * Actor của request hiện tại. Better Auth không bật cookie cache nên mỗi lần
 * đọc phiên là một truy vấn DB (kèm kiểm tra bảo trì); bọc `cache` để layout,
 * trang và `generateMetadata` dùng chung một lần đọc. Lỗi (khách, tài khoản
 * không hoạt động…) cũng được giữ nguyên cho mọi nơi gọi.
 */
export const getRequestActor = cache(async () => getM01Actor(await headers()));

/** Quyền vào cổng của người đang xem; dùng chung actor đã cache. */
export const getViewerPortalAccess = cache((role: Role) =>
  resolvePortalAccess(getRequestActor, role),
);

/**
 * Người đang xem trang: actor đã xác thực, locale và múi giờ hiển thị.
 * Dùng `cache` để khung layout và nội dung trang chỉ đọc hồ sơ một lần.
 */
export const getViewer = cache(async () => {
  const actor = await getRequestActor();
  const [profile, locale] = await Promise.all([
    getOwnProfile(actor),
    getLocale(),
  ]);
  return {
    actor,
    profile,
    locale,
    timeZone: profile?.profile?.timezone ?? DEFAULT_TIMEZONE,
  };
});

/** Signed URL ngắn hạn cho ảnh đại diện đã READY; lỗi thì dùng chữ viết tắt. */
export const getAvatarUrl = cache(async () => {
  const { actor, profile } = await getViewer();
  const assetId = profile?.profile?.avatarAssetId;
  if (!assetId) return null;
  try {
    return (await createMediaDownloadUrl(actor, assetId)).downloadUrl;
  } catch {
    return null;
  }
});

/** Workspace của giáo viên đang xem (null nếu chưa có); đọc một lần mỗi request. */
export const getViewerWorkspace = cache(async () => {
  const { actor } = await getViewer();
  if (actor.role !== "TEACHER") return null;
  try {
    return await getTeacherWorkspace(actor);
  } catch (error) {
    if (error instanceof DomainError && error.code === "WORKSPACE_NOT_FOUND")
      return null;
    throw error;
  }
});

/**
 * Actor học viên dựng từ hồ sơ đã đọc (email lấy từ hồ sơ), tránh đọc phiên
 * thêm một lần; null nếu người xem không phải học viên.
 */
export const getViewerStudentActor = cache(async () => {
  const { actor, profile } = await getViewer();
  if (actor.role !== "STUDENT" || !profile?.email) return null;
  return {
    id: actor.id,
    role: "STUDENT" as const,
    email: profile.email,
    requestId: actor.requestId,
  };
});

/**
 * Màu chủ đạo cho cổng học viên: màu giáo viên cấu hình ở Cài đặt workspace
 * của lớp đang học. Lỗi đọc màu không được làm hỏng khung cổng.
 */
export const getViewerStudentBrandColor = cache(async () => {
  const student = await getViewerStudentActor();
  if (!student) return null;
  try {
    return await getMemberBrandColor(student);
  } catch {
    return null;
  }
});
