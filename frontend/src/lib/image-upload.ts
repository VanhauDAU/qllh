"use client";

import { apiRequest, type ApiResult } from "./api-client";

const EXTENSIONS: Record<string, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
export const IMAGE_ACCEPT = Object.keys(EXTENSIONS).join(",");
/** STORAGE-012: 5 MB thập phân, khớp `M01_LIMITS.avatarBytes`. */
export const IMAGE_MAX_BYTES = 5_000_000;

type Kind = "avatar" | "support";
const endpoint: Record<Kind, string> = {
  avatar: "/api/m01/avatar",
  support: "/api/m01/support-attachment",
};

/**
 * Luồng tải ảnh M01: xin signed URL 5 phút → PUT thẳng vào quarantine →
 * báo hoàn tất → worker quét ClamAV/xử lý → chờ READY hoặc REJECTED.
 */
export async function uploadImage(
  kind: Kind,
  file: File,
  onStage?: (stage: "uploading" | "processing") => void,
): Promise<ApiResult<{ assetId: string; status: string }>> {
  const extension = EXTENSIONS[file.type];
  if (!extension) return { ok: false, code: "UNSUPPORTED_IMAGE" };
  if (file.size <= 0 || file.size > IMAGE_MAX_BYTES)
    return { ok: false, code: "INVALID_SIZE" };
  onStage?.("uploading");
  const reserved = await apiRequest<{ id: string; uploadUrl: string }>(
    endpoint[kind],
    {
      body: {
        originalName: file.name.slice(0, 255) || `image.${extension}`,
        extension,
        declaredMime: file.type,
        bytes: file.size,
      },
    },
  );
  if (!reserved.ok) return reserved;
  try {
    const put = await fetch(reserved.data.uploadUrl, {
      method: "PUT",
      headers: { "content-type": file.type },
      body: file,
    });
    if (!put.ok) return { ok: false, code: "UPLOAD_FAILED" };
  } catch {
    return { ok: false, code: "UPLOAD_FAILED" };
  }
  const completed = await apiRequest(endpoint[kind], {
    method: "PATCH",
    body: { assetId: reserved.data.id },
  });
  if (!completed.ok) return completed;
  onStage?.("processing");
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const state = await apiRequest<{ status: string; rejectionCode?: string }>(
      `/api/m01/support-attachment?assetId=${encodeURIComponent(reserved.data.id)}`,
    );
    if (!state.ok) return state;
    if (state.data?.status === "READY")
      return { ok: true, data: { assetId: reserved.data.id, status: "READY" } };
    if (state.data?.status === "REJECTED")
      return { ok: false, code: "IMAGE_REJECTED" };
  }
  // Vẫn đang chờ quét: ảnh sẽ tự xuất hiện khi worker xử lý xong.
  return {
    ok: true,
    data: { assetId: reserved.data.id, status: "PROCESSING" },
  };
}
