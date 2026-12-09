import { cache } from "react";
import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { getM01Actor } from "@qllh/backend/m01";
import { DomainError } from "@qllh/domain";
import {
  createMediaDownloadUrl,
  getOwnProfile,
  getTeacherWorkspace,
} from "@qllh/services";
import { DEFAULT_TIMEZONE } from "@/lib/format";

/**
 * Người đang xem trang: actor đã xác thực, locale và múi giờ hiển thị.
 * Dùng `cache` để khung layout và nội dung trang chỉ đọc hồ sơ một lần.
 */
export const getViewer = cache(async () => {
  const actor = await getM01Actor(await headers());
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
