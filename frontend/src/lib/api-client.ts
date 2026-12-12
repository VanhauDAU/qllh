"use client";

import { useCallback, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import { clearScopedDraftBackups } from "./autosave/draft-backup";
import { reportReachability } from "./use-online";

export type ApiResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; code: string; details?: Record<string, unknown> };

/** Gọi API M01 từ client và chuẩn hóa lỗi về mã để dịch. */
export async function apiRequest<T = unknown>(
  url: string,
  init: { method?: string; body?: unknown; idempotencyKey?: string } = {},
): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = {};
    if (init.body !== undefined) headers["content-type"] = "application/json";
    // Lệnh tạo dễ bị gửi lặp: gửi lại cùng key sau lỗi mạng không tạo bản ghi thứ hai.
    if (init.idempotencyKey) headers["idempotency-key"] = init.idempotencyKey;
    const response = await fetch(url, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: Object.keys(headers).length ? headers : undefined,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    reportReachability(true);
    const json = (await response.json().catch(() => null)) as {
      data?: T;
      error?: { code?: string; details?: Record<string, unknown> };
    } | null;
    if (response.ok) return { ok: true, data: json?.data as T };
    // Tài khoản vừa bị khóa: không để lại bản nháp của họ trên máy (AUD3-03).
    if (json?.error?.code === "ACCOUNT_NOT_ACTIVE") clearScopedDraftBackups();
    return {
      ok: false,
      code: json?.error?.code ?? `HTTP_${response.status}`,
      details: json?.error?.details,
    };
  } catch {
    reportReachability(false);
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

function randomKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Trang HTTP không phải localhost không có randomUUID (cần secure context).
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Idempotency-Key cho lệnh tạo dễ bị gửi lặp (M03 mục 11). `keyFor(body)` giữ
 * nguyên key khi gửi lại đúng dữ liệu đó (ví dụ bấm gửi lại sau lỗi mạng) và
 * tạo key mới khi dữ liệu đổi; gọi `reset()` sau khi gửi thành công.
 */
export function useIdempotencyKey() {
  const current = useRef<{ body: string; key: string } | null>(null);
  const keyFor = useCallback((body: unknown) => {
    const json = JSON.stringify(body) ?? "";
    if (current.current?.body !== json)
      current.current = { body: json, key: randomKey() };
    return current.current.key;
  }, []);
  const reset = useCallback(() => {
    current.current = null;
  }, []);
  return useMemo(() => ({ keyFor, reset }), [keyFor, reset]);
}
