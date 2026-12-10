"use client";

import { useEffect } from "react";
import { authClient } from "@/lib/auth-client";

/** Kênh báo kết quả từ popup về cửa sổ đăng nhập (cùng origin). */
const CHANNEL = "qllh-google-sign-in";
/** Trang trong popup mà Google quay về, xem `app/login/google/page.tsx`. */
const DONE_PATH = "/login/google";

type Result = { error?: string };

/** Trang đích sau khi đăng nhập xong trong popup và trang có lỗi tương ứng. */
function landing({ error }: Result) {
  return error ? `/login?error=${encodeURIComponent(error)}` : "/";
}

/** Mở popup giữa màn hình; trả null nếu trình duyệt chặn popup. */
function openPopup() {
  const width = 480;
  const height = 640;
  const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2);
  const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2);
  return window.open(
    "about:blank",
    "qllh-google",
    `popup=yes,width=${width},height=${height},left=${left},top=${top}`,
  );
}

/**
 * Đăng nhập Google trong cửa sổ popup thay vì rời trang. Popup được mở ngay
 * trong thao tác bấm (tránh bị chặn), sau đó mới lấy URL Google. Nếu trình
 * duyệt chặn popup thì chuyển hướng cả trang như cách cũ.
 * Trả về khi popup đã đóng mà chưa có kết quả (người dùng tự đóng).
 */
export async function signInWithGoogle(
  loginHint?: string,
): Promise<{ code?: string; status?: number } | undefined> {
  const popup = openPopup();
  if (!popup) {
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/",
      errorCallbackURL: "/login",
      loginHint,
    });
    return result?.error ?? undefined;
  }

  const result = await authClient.signIn.social({
    provider: "google",
    callbackURL: DONE_PATH,
    errorCallbackURL: DONE_PATH,
    loginHint,
    disableRedirect: true,
  });
  if (result.error || !result.data?.url) {
    popup.close();
    return result.error ?? { code: undefined, status: 500 };
  }
  popup.location.href = result.data.url;
  popup.focus();

  await new Promise<void>((resolve) => {
    const channel = new BroadcastChannel(CHANNEL);
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      // Đợi thêm một nhịp để kịp nhận tin nhắn gửi ngay trước khi đóng.
      window.setTimeout(finish, 300);
      window.clearInterval(timer);
    }, 500);
    function finish() {
      window.clearInterval(timer);
      channel.close();
      resolve();
    }
    channel.onmessage = (event: MessageEvent<Result>) => {
      finish();
      window.location.assign(landing(event.data ?? {}));
    };
  });
  return undefined;
}

/** Chạy trong popup: báo kết quả cho cửa sổ đăng nhập rồi đóng popup. */
export function GoogleSignInDone({ error }: { error?: string }) {
  useEffect(() => {
    const result: Result = error ? { error } : {};
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(result);
    channel.close();
    window.close();
    // Không đóng được (mở trực tiếp, không phải popup): đi tiếp trong cửa sổ này.
    const fallback = window.setTimeout(
      () => window.location.replace(landing(result)),
      500,
    );
    return () => window.clearTimeout(fallback);
  }, [error]);
  return null;
}
