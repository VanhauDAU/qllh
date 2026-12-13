"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { toPortalPath } from "@/features/portals/paths";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { apiQueryKey, useApiQuery } from "@/lib/api-query";

export const GOOGLE_STATUS_URL = "/api/integrations/google";

/** DTO `GET /api/integrations/google` (không có token). */
export type GoogleStatus = {
  available: boolean;
  unavailableReason: "ENV" | "DISABLED" | null;
  connected: boolean;
  status: "ACTIVE" | "NEEDS_RECONNECT" | null;
  email: string | null;
  connectedAt: string | null;
  differsFromLogin: boolean;
  scopes: string[];
  lastErrorCode: string | null;
};

export type ConnectOutcome =
  | { ok: true }
  | { ok: false; code: string }
  /** Đã chuyển cả trang sang Google (trình duyệt chặn cửa sổ bật lên). */
  | { ok: false; code: "REDIRECTED" };

type ConnectMessage = {
  type: "qllh:google-connect";
  ok: boolean;
  error: string | null;
};

function isConnectMessage(value: unknown): value is ConnectMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "qllh:google-connect"
  );
}

function currentPath() {
  return `${toPortalPath("teacher", window.location.pathname)}${window.location.search}`;
}

/**
 * Trạng thái kết nối Google của workspace và lệnh kết nối qua cửa sổ bật lên
 * (thiết kế mục 9.2): form đang nhập ở trang gốc giữ nguyên. Trình duyệt chặn
 * cửa sổ bật lên → chuyển cả trang, quay lại `returnTo`.
 */
export function useGoogleIntegration(options: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  const query = useApiQuery<GoogleStatus>(GOOGLE_STATUS_URL, {
    enabled: options.enabled,
  });
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["integration"], () => query.refetch());
  const [connecting, setConnecting] = useState(false);
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);

  const refresh = useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: apiQueryKey(GOOGLE_STATUS_URL),
      }),
    [queryClient],
  );

  const connect = useCallback(
    async (returnTo?: string): Promise<ConnectOutcome> => {
      cleanup.current?.();
      setConnecting(true);
      // Mở cửa sổ ngay trong thao tác bấm (trình duyệt chỉ cho phép lúc này),
      // rồi mới gán URL Google khi server trả về.
      const popup = window.open(
        "about:blank",
        "qllh-google-connect",
        "popup,width=520,height=680",
      );
      const target = returnTo ?? currentPath();
      const started = await apiRequest<{ authorizeUrl: string }>(
        "/api/integrations/google/connect",
        { body: { returnTo: target, popup: popup !== null } },
      );
      if (!started.ok) {
        popup?.close();
        setConnecting(false);
        return { ok: false, code: started.code };
      }
      if (!popup) {
        window.location.assign(started.data.authorizeUrl);
        return { ok: false, code: "REDIRECTED" };
      }
      popup.location.href = started.data.authorizeUrl;
      return new Promise<ConnectOutcome>((resolve) => {
        let done = false;
        const channel =
          typeof BroadcastChannel === "function"
            ? new BroadcastChannel("qllh-google-connect")
            : null;
        const finish = (outcome: ConnectOutcome) => {
          if (done) return;
          done = true;
          cleanup.current?.();
          setConnecting(false);
          void refresh();
          resolve(outcome);
        };
        const onMessage = (data: unknown) => {
          if (!isConnectMessage(data)) return;
          finish(
            data.ok
              ? { ok: true }
              : { ok: false, code: data.error ?? "GOOGLE_CONNECT_FAILED" },
          );
        };
        const onWindowMessage = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          onMessage(event.data);
        };
        const onChannel = (event: MessageEvent) => onMessage(event.data);
        // Người dùng tự đóng cửa sổ: coi như hủy (đọc lại trạng thái phòng khi
        // kết nối đã xong mà tin nhắn bị chặn).
        const timer = window.setInterval(() => {
          if (popup.closed)
            window.setTimeout(
              () => finish({ ok: false, code: "GOOGLE_CONNECT_CANCELLED" }),
              400,
            );
        }, 600);
        window.addEventListener("message", onWindowMessage);
        channel?.addEventListener("message", onChannel);
        cleanup.current = () => {
          window.clearInterval(timer);
          window.removeEventListener("message", onWindowMessage);
          channel?.close();
          cleanup.current = null;
        };
      });
    },
    [refresh],
  );

  return {
    status: query.data,
    loading: query.isPending,
    error: query.error,
    refresh,
    connect,
    connecting,
  };
}
