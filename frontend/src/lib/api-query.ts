"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiRequest } from "./api-client";

/** Lỗi API mang mã để dịch bằng `useErrorText`. */
export class ApiQueryError extends Error {
  constructor(
    readonly code: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(code);
  }
}

/** Chỉ thử lại lỗi mạng/máy chủ; 4xx (không quyền, không tồn tại…) báo ngay. */
function shouldRetry(failureCount: number, error: unknown) {
  if (failureCount >= 1) return false;
  const code = error instanceof ApiQueryError ? error.code : "";
  return code === "NETWORK_ERROR" || /^HTTP_5\d\d$/.test(code);
}

export const apiQueryKey = (url: string) => ["api", url] as const;

/**
 * GET một API và cache theo URL (React Query). Quay lại trang/tab đã xem hiện
 * dữ liệu đã có ngay rồi làm mới ngầm (vẫn luôn tải lại khi mở như trước, chỉ
 * không còn màn hình chờ trắng). `url = null` để tạm chưa tải.
 * - `keepPrevious`: danh sách có lọc/phân trang giữ kết quả cũ trong lúc tải
 *   kết quả mới (xem `isPlaceholderData`) thay vì nháy về khung chờ.
 * - `enabled: false`: chưa tải nhưng vẫn trả dữ liệu đã có trong cache.
 * - `cacheMs`: dữ liệu có hạn (signed URL…): coi là mới và giữ trong cache
 *   tối đa chừng ấy ms rồi bỏ, để không bao giờ dùng lại bản đã hết hạn.
 */
export function useApiQuery<T>(
  url: string | null,
  options: {
    keepPrevious?: boolean;
    enabled?: boolean;
    cacheMs?: number;
    /** Cho phép request trả lỗi ngay khi mất mạng thay vì đợi kết nối lại. */
    networkMode?: "always";
  } = {},
) {
  return useQuery<T, ApiQueryError>({
    placeholderData: options.keepPrevious ? keepPreviousData : undefined,
    queryKey: apiQueryKey(url ?? ""),
    enabled: url !== null && options.enabled !== false,
    retry: shouldRetry,
    ...(options.networkMode
      ? { networkMode: options.networkMode, refetchOnReconnect: true }
      : {}),
    staleTime: options.cacheMs ?? 0,
    ...(options.cacheMs === undefined ? {} : { gcTime: options.cacheMs }),
    // Không tự tải lại khi quay về cửa sổ: màn hình có form đang sửa dựa vào
    // `version` của dữ liệu, đổi ngầm sẽ làm mất phần đang nhập.
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await apiRequest<T>(url!);
      if (!result.ok) throw new ApiQueryError(result.code, result.details);
      return result.data;
    },
  });
}
