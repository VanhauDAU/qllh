"use client";
import {
  type FocusEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { type ApiResult, useErrorText } from "@/lib/api-client";
import {
  clearDraftBackup,
  isTransientSaveError,
  readDraftBackup,
  writeDraftBackup,
} from "./draft-backup";
import { autosaveDelay, focusLeftContainer } from "./timing";

/**
 * - `pending`: có thay đổi, chờ nhịp gõ.
 * - `error`: gửi lỗi (mất mạng/máy chủ) — giữ thay đổi, bản sao trên máy.
 * - `conflict`: server báo lệch phiên bản (sửa ở tab/thiết bị khác). Bản đang
 *   soạn được GIỮ, không tự ghi đè; người dùng chọn `resolve("mine"|"server")`.
 */
export type SaveStatus = "pending" | "saving" | "saved" | "error" | "conflict";

/** Vừa lỗi/xung đột: không tự gửi tiếp (đọc qua hàm vì ref đổi sau `await`). */
const settledOnFailure = (ref: { current: SaveStatus | null }) =>
  ref.current === "error" || ref.current === "conflict";

export type Versioned<T> = { value: T; version: number };

/**
 * Tự lưu một bản ghi có phiên bản (giáo án, tổng quan lớp…) theo nhịp chung ở
 * `./timing.ts`: gửi bản đầy đủ kèm `expectedVersion`; đang gửi mà gõ tiếp thì
 * gửi lượt sau với phiên bản mới.
 *
 * Bảo vệ dữ liệu:
 * - Lệch phiên bản (`staleCode`) → trạng thái `conflict`, giữ bản đang soạn,
 *   tải bản server mới nhất (`fetchLatest`) để người dùng chọn; `flush()` trả
 *   false cho tới khi xử lý xong.
 * - `backupKey`: mọi thay đổi chưa lên server được sao vào trình duyệt; mở lại
 *   (kể cả sau khi chuyển trang lúc mất mạng) thì khôi phục — cùng phiên bản
 *   gốc thì lưu tiếp, khác thì vào `conflict`.
 * - Rời màn: lưu nốt phần đang chờ (kể cả phần vừa lỗi); đóng trang lúc chưa
 *   lưu: trình duyệt cảnh báo.
 * - `remote`: bản server nơi dùng vừa tải lại (realtime, tab/thiết bị khác vừa
 *   lưu). Chỉ áp khi phiên bản mới hơn VÀ không còn gì chưa lưu — đang soạn dở
 *   thì bỏ qua, lần lưu sau sẽ gặp xung đột và người dùng chọn bản.
 */
export function useVersionedAutosave<T>({
  initial,
  version,
  save,
  staleCode,
  fetchLatest,
  backupKey,
  onSaved,
  remote,
}: {
  initial: T;
  version: number;
  save: (
    value: T,
    expectedVersion: number,
  ) => Promise<ApiResult<{ version: number }>>;
  staleCode: string;
  /** Bản server mới nhất (khi xung đột). null = tải lỗi. */
  fetchLatest: () => Promise<Versioned<T> | null>;
  backupKey?: string;
  onSaved?: () => unknown;
  remote?: Versioned<T>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  /** Khôi phục bản sao trên máy (chỉ đọc một lần khi mount). */
  const [boot] = useState(() => {
    const backup = backupKey ? readDraftBackup<T>(backupKey) : null;
    if (!backup) return null;
    if (JSON.stringify(backup.value) === JSON.stringify(initial)) {
      clearDraftBackup(backupKey!);
      return null;
    }
    return {
      value: backup.value,
      conflict: backup.baseVersion !== version,
    };
  });
  const [value, setValue] = useState<T>(boot ? boot.value : initial);
  const [status, setStatusState] = useState<SaveStatus | null>(
    boot ? (boot.conflict ? "conflict" : "pending") : null,
  );
  const statusRef = useRef(status);
  const setStatus = useCallback((next: SaveStatus | null) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);
  const latest = useRef({ value: boot ? boot.value : initial, version });
  const dirty = useRef(Boolean(boot && !boot.conflict));
  /** Lúc bắt đầu có thay đổi chưa lưu (cho mốc tối đa khi gõ liên tục). */
  const dirtySince = useRef<number | null>(dirty.current ? Date.now() : null);
  /** Bản đã lưu gần nhất, để bỏ qua lần gửi không đổi gì. */
  const savedJson = useRef(JSON.stringify(initial));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const callbacks = useRef({ save, fetchLatest, onSaved });
  useEffect(() => {
    callbacks.current = { save, fetchLatest, onSaved };
  });

  const backup = useCallback(() => {
    if (backupKey)
      writeDraftBackup(backupKey, latest.current.value, latest.current.version);
  }, [backupKey]);
  const dropBackup = useCallback(() => {
    if (backupKey) clearDraftBackup(backupKey);
  }, [backupKey]);

  const persist = useCallback(async (): Promise<void> => {
    timer.current = null;
    if (inflight.current) await inflight.current;
    if (!dirty.current || statusRef.current === "conflict") return;
    dirty.current = false;
    dirtySince.current = null;
    const { value: body, version: base } = latest.current;
    const json = JSON.stringify(body);
    if (json === savedJson.current) {
      // Gõ rồi xóa về đúng bản đã lưu: không cần gửi.
      dropBackup();
      setStatus(statusRef.current === null ? null : "saved");
      return;
    }
    const task = (async () => {
      setStatus("saving");
      const result = await callbacks.current.save(body, base);
      if (result.ok) {
        latest.current.version = result.data.version;
        savedJson.current = json;
        if (dirty.current) backup();
        else dropBackup();
        setStatus(dirty.current ? "pending" : "saved");
        void callbacks.current.onSaved?.();
        return;
      }
      if (result.code === staleCode) {
        // Giữ nguyên bản đang soạn (kể cả phần gõ thêm lúc đang lưu); không
        // tự lưu tiếp cho tới khi người dùng chọn bản.
        dirty.current = false;
        dirtySince.current = null;
        backup();
        setStatus("conflict");
        toast.info(t("autosaveConflictToast"));
        return;
      }
      // Lỗi mạng/máy chủ: giữ thay đổi (bộ nhớ + bản sao trên máy); lần sửa
      // tiếp theo, `retry`, `flush` hoặc lúc rời màn sẽ gửi lại.
      dirty.current = true;
      dirtySince.current ??= Date.now();
      const transient = isTransientSaveError(result.code);
      if (transient) backup();
      else dropBackup();
      setStatus("error");
      toast.error(errorText(result.code), {
        description:
          backupKey && transient ? t("autosaveKeptOnDevice") : undefined,
      });
    })();
    inflight.current = task;
    await task;
    inflight.current = null;
    // Có sửa thêm trong lúc lưu: lưu tiếp với phiên bản mới (trừ khi vừa
    // lỗi/xung đột — chờ người dùng thử lại hoặc chọn bản).
    if (dirty.current && !timer.current && !settledOnFailure(statusRef))
      await persist();
  }, [backup, backupKey, dropBackup, errorText, setStatus, staleCode, t]);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () => void persist(),
      autosaveDelay(dirtySince.current ?? Date.now(), Date.now()),
    );
  }, [persist]);

  const update = useCallback(
    (next: T) => {
      latest.current.value = next;
      setValue(next);
      backup();
      if (statusRef.current === "conflict") return;
      dirty.current = true;
      dirtySince.current ??= Date.now();
      setStatus("pending");
      schedule();
    },
    [backup, schedule, setStatus],
  );

  /** Gửi lại sau lỗi mạng/máy chủ. */
  const retry = useCallback(() => {
    if (statusRef.current === "conflict") return;
    dirty.current = true;
    void persist();
  }, [persist]);

  /**
   * Xử lý xung đột: `mine` ghi bản đang soạn lên phiên bản server mới nhất
   * (người dùng đã thấy cảnh báo và chủ động chọn); `server` bỏ bản đang soạn,
   * dùng bản server. Trả về bản server khi chọn `server` để nơi dùng dựng lại
   * phần phụ thuộc (nếu có).
   */
  const resolve = useCallback(
    async (choice: "mine" | "server") => {
      const fresh = await callbacks.current.fetchLatest();
      if (!fresh) {
        toast.error(errorText("NETWORK_ERROR"));
        return false;
      }
      savedJson.current = JSON.stringify(fresh.value);
      latest.current.version = fresh.version;
      if (choice === "server") {
        latest.current.value = fresh.value;
        setValue(fresh.value);
        dirty.current = false;
        dirtySince.current = null;
        dropBackup();
        setStatus("saved");
        return true;
      }
      dirty.current = true;
      dirtySince.current = Date.now();
      setStatus("pending");
      backup();
      await persist();
      return statusRef.current === "saved";
    },
    [backup, dropBackup, errorText, persist, setStatus],
  );

  /**
   * Lưu ngay phần đang chờ (trước khi in, sao chép, dùng mẫu, gửi…). Trả về
   * true chỉ khi mọi thay đổi đã nằm trên server — false khi còn lỗi hoặc
   * xung đột chưa xử lý.
   */
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    await persist();
    if (inflight.current) await inflight.current;
    return (
      !dirty.current &&
      statusRef.current !== "error" &&
      statusRef.current !== "conflict"
    );
  }, [persist]);

  /**
   * Gắn vào khung chứa các ô nhập: rời khung (bấm ra ngoài, chuyển sang phần
   * khác) thì lưu ngay; chuyển giữa các ô trong cùng khung vẫn chờ nhịp gõ.
   */
  const onBlur = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      if (focusLeftContainer(event) && dirty.current) void flush();
    },
    [flush],
  );

  // Bản server mới hơn (tab/thiết bị khác vừa lưu): áp khi đang không soạn dở.
  const remoteRef = useRef(remote);
  useEffect(() => {
    remoteRef.current = remote;
  });
  const remoteVersion = remote?.version ?? -1;
  useEffect(() => {
    const next = remoteRef.current;
    if (!next || next.version <= latest.current.version) return;
    if (
      dirty.current ||
      inflight.current ||
      timer.current ||
      statusRef.current === "conflict" ||
      statusRef.current === "error"
    )
      return;
    latest.current = { value: next.value, version: next.version };
    savedJson.current = JSON.stringify(next.value);
    setValue(next.value);
  }, [remoteVersion]);

  // Khôi phục từ bản sao trên máy: báo một lần, cùng phiên bản thì lưu tiếp.
  const restored = useRef(false);
  useEffect(() => {
    if (!boot || restored.current) return;
    restored.current = true;
    if (boot.conflict) toast.info(t("autosaveConflictToast"));
    else {
      toast.info(t("autosaveRestored"));
      schedule();
    }
  }, [boot, schedule, t]);

  // Rời màn: lưu nốt phần đang chờ; cảnh báo khi đóng trang lúc chưa lưu.
  // Đăng ký MỘT lần (đọc hàm qua ref): nếu phụ thuộc vào `persist`, mỗi lần
  // hàm đổi (đổi ngôn ngữ…) cleanup sẽ chạy như "rời màn" và gửi lặp sau lỗi.
  const actions = useRef({ persist, flush });
  useEffect(() => {
    actions.current = { persist, flush };
  });
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current || inflight.current || statusRef.current === "conflict")
        event.preventDefault();
    };
    // Ẩn tab / khóa máy / chuyển app trên điện thoại: lưu ngay, vì trình duyệt
    // có thể đóng trang mà không báo beforeunload.
    const hidden = () => {
      if (document.visibilityState === "hidden" && dirty.current)
        void actions.current.flush();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hidden);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      // Kể cả phần vừa lỗi: thử gửi lần cuối; không được thì bản sao trên máy
      // còn đó cho lần mở sau.
      if (dirty.current) void actions.current.persist();
    };
  }, []);

  return {
    value,
    update,
    flush,
    retry,
    resolve,
    onBlur,
    status,
    /** Phiên bản server làm gốc cho lần ghi tiếp (sao chép, dùng mẫu). */
    version: () => latest.current.version,
    saving: status === "pending" || status === "saving",
    conflict: status === "conflict",
  };
}
