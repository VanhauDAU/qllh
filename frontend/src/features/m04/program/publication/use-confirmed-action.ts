"use client";
import { useRef, useState } from "react";
import { apiRequest, useIdempotencyKey } from "@/lib/api-client";

/** Bản đã xem không còn đúng: phải xem lại rồi xác nhận lần nữa. */
const STALE_CODES = new Set([
  "LESSON_PLAN_STALE",
  "SYLLABUS_STALE",
  "PROGRAM_PUBLICATION_STALE",
  "PROGRAM_LESSON_STALE",
  "PROGRAM_PREVIEW_EXPIRED",
  "PROGRAM_PREVIEW_MISMATCH",
]);
const uncertain = (code: string) =>
  code === "NETWORK_ERROR" ||
  code === "INTERNAL_ERROR" ||
  /^HTTP_5\d\d$/.test(code);

export type ActionNotice =
  { kind: "stale" } | { kind: "notDone" } | { kind: "error"; code: string };

/**
 * Gửi một thao tác công bố đã được xem trước (thiết kế 6.4).
 * - Cùng nội dung gửi lại thì cùng Idempotency-Key: không bao giờ chạy hai lần.
 * - Mất mạng giữa chừng → `unknown`: phải đọc lại trạng thái trước khi gửi tiếp.
 * - Dữ liệu vừa đổi ở nơi khác → tải bản mới, báo và chờ người dùng xác nhận
 *   lại; không tự dùng bản mới mà giáo viên chưa xem.
 */
export function useConfirmedAction<Result>({
  url,
  refresh,
  onDone,
}: {
  url: string;
  /** Đọc lại trạng thái: true = đã khác lúc gửi, null = chưa đọc được. */
  refresh: () => Promise<boolean | null>;
  onDone: (result: Result) => void;
}) {
  const keys = useIdempotencyKey();
  const [phase, setPhase] = useState<"idle" | "sending" | "unknown">("idle");
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const last = useRef<{ body: object; token: string } | null>(null);

  const send = async (body: object, token: string) => {
    last.current = { body, token };
    setPhase("sending");
    setNotice(null);
    const result = await apiRequest<Result>(url, {
      body: { ...body, previewToken: token },
      idempotencyKey: keys.keyFor(body),
    });
    if (result.ok) {
      keys.reset();
      onDone(result.data);
      return;
    }
    if (uncertain(result.code)) {
      setPhase("unknown");
      return;
    }
    if (STALE_CODES.has(result.code)) {
      await refresh();
      setNotice({ kind: "stale" });
    } else setNotice({ kind: "error", code: result.code });
    setPhase("idle");
  };

  const check = async () => {
    setPhase("sending");
    const changed = await refresh();
    if (changed === null) setPhase("unknown");
    else if (changed && last.current)
      // Gửi lại đúng lệnh cũ với đúng khóa cũ: nếu nó đã chạy, máy chủ trả lại
      // kết quả đã lưu; nếu ai đó vừa đổi, máy chủ báo lệch.
      await send(last.current.body, last.current.token);
    else {
      setNotice({ kind: "notDone" });
      setPhase("idle");
    }
  };

  return { phase, notice, clearNotice: () => setNotice(null), send, check };
}
