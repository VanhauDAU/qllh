"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@qllh/ui/components/sonner";
import { type ApiResult, useErrorText } from "@/lib/api-client";

const AUTOSAVE_MS = 800;

export type SaveStatus = "pending" | "saving" | "saved" | "error";

/**
 * Tự lưu một bản ghi có phiên bản (giáo án, tổng quan lớp). Gõ xong 800 ms thì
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
    failed.current = false;
    const task = (async () => {
      setStatus("saving");
      const { value: body, version: base } = latest.current;
      const result = await callbacks.current.save(body, base);
      if (result.ok) {
        latest.current.version = result.data.version;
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
      setStatus("pending");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void persist(), AUTOSAVE_MS);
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

  // Rời màn: lưu nốt phần đang chờ; cảnh báo khi đóng trang lúc chưa lưu.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current || inflight.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (timer.current) {
        clearTimeout(timer.current);
        void persist();
      }
    };
  }, [persist]);

  return {
    value,
    update,
    flush,
    status,
    /** Phiên bản server làm gốc cho lần ghi tiếp (sao chép, dùng mẫu). */
    version: () => latest.current.version,
    saving: status === "pending" || status === "saving",
  };
}
