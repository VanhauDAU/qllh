"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";

export type ApiResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; code: string; details?: Record<string, unknown> };

/** Gọi API M01 từ client và chuẩn hóa lỗi về mã để dịch. */
export async function apiRequest<T = unknown>(
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers:
        init.body === undefined
          ? undefined
          : { "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const json = (await response.json().catch(() => null)) as {
      data?: T;
      error?: { code?: string; details?: Record<string, unknown> };
    } | null;
    if (response.ok) return { ok: true, data: json?.data as T };
    return {
      ok: false,
      code: json?.error?.code ?? `HTTP_${response.status}`,
      details: json?.error?.details,
    };
  } catch {
    return { ok: false, code: "NETWORK_ERROR" };
  }
}

/**
 * Trả về câu thông báo lỗi đã dịch theo mã lỗi của API.
 *
 * Hàm trả về phải giữ nguyên tham chiếu giữa các lần render (chỉ đổi khi đổi
 * ngôn ngữ): các màn hình đưa nó vào deps của `useCallback`/`useEffect` tải dữ
 * liệu, nên một hàm mới mỗi lần render sẽ gây vòng lặp gọi API vô hạn.
 */
export function useErrorText() {
  const t = useTranslations();
  return useCallback(
    (code: string | undefined, status?: number) => {
      // Better Auth trả 429 không kèm mã riêng khi giới hạn tần suất.
      const known = code && t.has(`err_${code}`);
      const normalized = known
        ? code
        : status === 429 || code === "HTTP_429"
          ? "RATE_LIMITED"
          : (code ?? "");
      const key = `err_${normalized}`;
      return t.has(key) ? t(key) : t("error");
    },
    [t],
  );
}
