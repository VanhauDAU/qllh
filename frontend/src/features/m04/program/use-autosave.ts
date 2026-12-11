"use client";
import {
  type FocusEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "@qllh/ui/components/sonner";
import { type ApiResult, useErrorText } from "@/lib/api-client";

/**
 * Nhịp tự lưu (đo theo cách người dùng soạn văn bản dài):
 * - Ngừng gõ `IDLE_MS` thì lưu — đủ dài để không gửi giữa hai từ, đủ ngắn để
 *   đóng tab ngay sau khi gõ vẫn kịp (còn có cảnh báo beforeunload).
 * - Gõ liên tục không nghỉ thì cứ `MAX_WAIT_MS` lưu một lần, không để dồn.
 * - Rời ô nhập (blur), ẩn tab/thu nhỏ app, đổi buổi: lưu ngay.
 * - Nội dung giống bản đã lưu (gõ rồi xóa) thì không gửi.
 */
export const AUTOSAVE_IDLE_MS = 1500;
export const AUTOSAVE_MAX_WAIT_MS = 10_000;

/** Thời gian chờ trước lần lưu kế tiếp, tính từ lúc bắt đầu có thay đổi chưa lưu. */
export function autosaveDelay(dirtySince: number, now: number) {
  return Math.max(
    0,
    Math.min(AUTOSAVE_IDLE_MS, dirtySince + AUTOSAVE_MAX_WAIT_MS - now),
  );
}

export type SaveStatus = "pending" | "saving" | "saved" | "error";

/**
 * Tự lưu một bản ghi có phiên bản (giáo án, tổng quan lớp) theo nhịp ở trên:
 * gửi bản đầy đủ kèm `expectedVersion`; đang gửi mà gõ tiếp thì gửi lượt sau
 * với phiên bản mới. Lệch phiên bản (`staleCode`) → báo và gọi `onStale` để
 * nơi dùng tải lại bản server. Rời màn (đổi buổi) vẫn lưu nốt phần đang chờ.
 */
export function useAutosave<T>({
  initial,
  version,
  save,
  staleCode,
  staleText,
  onStale,
  onSaved,
}: {
  initial: T;
  version: number;
  save: (
    value: T,
    expectedVersion: number,
  ) => Promise<ApiResult<{ version: number }>>;
  staleCode: string;
  staleText: string;
  onStale: () => unknown;
  onSaved?: () => unknown;
}) {
  const errorText = useErrorText();
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState<SaveStatus | null>(null);
  const latest = useRef({ value: initial, version });
  const dirty = useRef(false);
  /** Lúc bắt đầu có thay đổi chưa lưu (cho mốc tối đa khi gõ liên tục). */
  const dirtySince = useRef<number | null>(null);
  /** Bản đã lưu gần nhất, để bỏ qua lần gửi không đổi gì. */
  const savedJson = useRef(JSON.stringify(initial));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const failed = useRef(false);
  const callbacks = useRef({ save, onStale, onSaved });
  useEffect(() => {
    callbacks.current = { save, onStale, onSaved };
  });

  const persist = useCallback(async (): Promise<void> => {
    timer.current = null;
    if (inflight.current) await inflight.current;
    if (!dirty.current) return;
    dirty.current = false;
    dirtySince.current = null;
    failed.current = false;
    const { value: body, version: base } = latest.current;
    const json = JSON.stringify(body);
    if (json === savedJson.current) {
      // Gõ rồi xóa về đúng bản đã lưu: không cần gửi.
      setStatus((current) => (current === null ? null : "saved"));
      return;
    }
    const task = (async () => {
      setStatus("saving");
      const result = await callbacks.current.save(body, base);
      if (result.ok) {
        latest.current.version = result.data.version;
        savedJson.current = json;
        setStatus(dirty.current ? "pending" : "saved");
        void callbacks.current.onSaved?.();
        return;
      }
      if (result.code === staleCode) {
        dirty.current = false;
        setStatus(null);
        toast.info(staleText);
        void callbacks.current.onStale();
        return;
      }
      // Giữ thay đổi: lần sửa tiếp theo (hoặc flush) gửi lại, không tự lặp.
      dirty.current = true;
      dirtySince.current ??= Date.now();
      failed.current = true;
      setStatus("error");
      toast.error(errorText(result.code));
    })();
    inflight.current = task;
    await task;
    inflight.current = null;
    // Có sửa thêm trong lúc lưu: lưu tiếp với phiên bản mới.
    if (dirty.current && !failed.current && !timer.current) await persist();
  }, [errorText, staleCode, staleText]);

  const update = useCallback(
    (next: T) => {
      latest.current.value = next;
      setValue(next);
      dirty.current = true;
      dirtySince.current ??= Date.now();
      setStatus("pending");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(
        () => void persist(),
        autosaveDelay(dirtySince.current, Date.now()),
      );
    },
    [persist],
  );

  /** Lưu ngay phần đang chờ (trước khi in, sao chép, dùng mẫu…). */
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    await persist();
    if (inflight.current) await inflight.current;
    return !dirty.current;
  }, [persist]);

  /**
   * Gắn vào khung chứa các ô nhập: rời khung (bấm ra ngoài, chuyển sang phần
   * khác) thì lưu ngay; chuyển giữa các ô trong cùng khung vẫn chờ nhịp gõ.
   */
  const onBlur = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (next instanceof Node && event.currentTarget.contains(next)) return;
      if (dirty.current) void flush();
    },
    [flush],
  );

  // Rời màn: lưu nốt phần đang chờ; cảnh báo khi đóng trang lúc chưa lưu.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current || inflight.current) event.preventDefault();
    };
    // Ẩn tab / khóa máy / chuyển app trên điện thoại: lưu ngay, vì trình duyệt
    // có thể đóng trang mà không báo beforeunload.
    const hidden = () => {
      if (document.visibilityState === "hidden" && dirty.current) void flush();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hidden);
      if (timer.current) {
        clearTimeout(timer.current);
        void persist();
      }
    };
  }, [persist, flush]);

  return {
    value,
    update,
    flush,
    onBlur,
    status,
    /** Phiên bản server làm gốc cho lần ghi tiếp (sao chép, dùng mẫu). */
    version: () => latest.current.version,
    saving: status === "pending" || status === "saving",
  };
}
