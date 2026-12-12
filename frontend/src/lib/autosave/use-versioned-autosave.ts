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
  currentDraftScope,
  isCorrectableSaveError,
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

/**
 * `generation`: định danh bản nháp, đổi khi bản cũ bị bỏ/đăng và bản mới ra
 * đời. Số phiên bản chỉ so được trong cùng một `generation` (Audit 06, EXT-01).
 */
export type Versioned<T> = { value: T; version: number; generation?: string };

/**
 * Tự lưu một bản ghi có phiên bản (giáo án, tổng quan lớp…) theo nhịp chung ở
 * `./timing.ts`: gửi bản đầy đủ kèm `expectedVersion`; đang gửi mà gõ tiếp thì
 * gửi lượt sau với phiên bản mới.
 *
 * Bảo vệ dữ liệu:
 * - Lệch phiên bản (`staleCode`) → trạng thái `conflict`, giữ bản đang soạn,
 *   tải bản server mới nhất (`fetchLatest`) để người dùng chọn; `flush()` trả
 *   false cho tới khi xử lý xong. Phiên bản gốc KHÔNG đổi trong lúc xung đột, kể
 *   cả khi gõ thêm và tải lại trang: chỉ lựa chọn của người dùng mới đổi gốc.
 * - `backupKey`: mọi thay đổi chưa lên server được sao vào trình duyệt; mở lại
 *   (kể cả sau khi chuyển trang lúc mất mạng) thì khôi phục — cùng bản nháp và
 *   cùng phiên bản gốc thì lưu tiếp, khác thì vào `conflict`. Máy không giữ được
 *   bản sao thì `unprotected` = true.
 * - Nội dung bị từ chối nhưng sửa được (quá dài, điểm vượt thang…): giữ bản sao,
 *   chờ người dùng sửa, không tự gửi lại.
 * - Rời màn: lưu nốt phần đang chờ (kể cả phần vừa lỗi); đóng trang lúc chưa
 *   lưu: trình duyệt cảnh báo.
 * - `remote`: bản server nơi dùng vừa tải lại (realtime, tab/thiết bị khác vừa
 *   lưu). Chỉ áp khi phiên bản mới hơn VÀ không còn gì chưa lưu — đang soạn dở
 *   thì bỏ qua, lần lưu sau sẽ gặp xung đột và người dùng chọn bản.
 */
export function useVersionedAutosave<T>({
  initial,
  version,
  generation,
  save,
  staleCode,
  fetchLatest,
  backupKey,
  onSaved,
  remote,
}: {
  initial: T;
  version: number;
  generation?: string;
  save: (
    value: T,
    expectedVersion: number,
    generation?: string,
  ) => Promise<ApiResult<{ version: number; generation?: string }>>;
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
      version: backup.baseVersion,
      generation: backup.generation,
      rejected: backup.rejected === true,
      conflict:
        backup.baseVersion !== version || backup.generation !== generation,
    };
  });
  const [value, setValue] = useState<T>(boot ? boot.value : initial);
  const [status, setStatusState] = useState<SaveStatus | null>(
    boot
      ? boot.conflict
        ? "conflict"
        : boot.rejected
          ? "error"
          : "pending"
      : null,
  );
  const statusRef = useRef(status);
  const setStatus = useCallback((next: SaveStatus | null) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);
  /** Bản đang soạn và gốc server của nó. */
  const latest = useRef<Versioned<T>>(
    boot
      ? {
          value: boot.value,
          version: boot.version,
          generation: boot.generation,
        }
      : { value: initial, version, generation },
  );
  /** Bản server đã báo cho người dùng khi xung đột; `mine` chỉ ghi lên bản này. */
  const seen = useRef<Versioned<T> | null>(
    boot?.conflict ? { value: initial, version, generation } : null,
  );
  const dirty = useRef(Boolean(boot && !boot.conflict));
  /** Lúc bắt đầu có thay đổi chưa lưu (cho mốc tối đa khi gõ liên tục). */
  const dirtySince = useRef<number | null>(dirty.current ? Date.now() : null);
  /** Bản đã lưu gần nhất, để bỏ qua lần gửi không đổi gì. */
  const savedJson = useRef(JSON.stringify(initial));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  /** Nội dung vừa bị từ chối: chỉ gửi lại khi người dùng sửa hoặc bấm thử lại. */
  const rejected = useRef(Boolean(boot && !boot.conflict && boot.rejected));
  /** Đang xóa/bỏ bản nháp (`discardWith`): không gửi lượt lưu nào. */
  const held = useRef(false);
  const mounted = useRef(true);
  const scope = useRef(currentDraftScope());
  const [unprotected, setUnprotected] = useState(false);
  const callbacks = useRef({ save, fetchLatest, onSaved });
  useEffect(() => {
    callbacks.current = { save, fetchLatest, onSaved };
  });

  /**
   * Đã rời màn mà lần mở sau đang dùng chung bản sao với nội dung khác: câu trả
   * lời muộn của màn cũ không được ghi đè hay xóa bản sao đó.
   */
  const replaced = useCallback(() => {
    if (mounted.current || !backupKey) return false;
    const kept = readDraftBackup<T>(backupKey);
    // Không còn bản sao: lần mở sau đã xử lý xong, đừng tạo lại.
    return (
      !kept ||
      JSON.stringify(kept.value) !== JSON.stringify(latest.current.value)
    );
  }, [backupKey]);
  /** Trả về true khi máy đã giữ được bản sao. */
  const backup = useCallback(() => {
    if (!backupKey || replaced()) return false;
    scope.current ??= currentDraftScope();
    const { value: body, version: base, generation: id } = latest.current;
    const kept = writeDraftBackup(backupKey, body, base, Date.now(), {
      scope: scope.current,
      generation: id,
      rejected: rejected.current || undefined,
    });
    setUnprotected(!kept);
    return kept;
  }, [backupKey, replaced]);
  const dropBackup = useCallback(() => {
    if (!backupKey || replaced()) return;
    clearDraftBackup(backupKey, scope.current);
    setUnprotected(false);
  }, [backupKey, replaced]);

  const persist = useCallback(async (): Promise<void> => {
    timer.current = null;
    while (inflight.current) await inflight.current;
    if (held.current || !dirty.current || statusRef.current === "conflict")
      return;
    dirty.current = false;
    dirtySince.current = null;
    const { value: body, version: base, generation: id } = latest.current;
    const json = JSON.stringify(body);
    if (json === savedJson.current) {
      // Gõ rồi xóa về đúng bản đã lưu: không cần gửi.
      dropBackup();
      setStatus(statusRef.current === null ? null : "saved");
      return;
    }
    const task = (async () => {
      setStatus("saving");
      const saved = (next: { version: number; generation?: string }) => {
        latest.current.version = next.version;
        latest.current.generation = next.generation ?? id;
        savedJson.current = json;
        rejected.current = false;
        if (dirty.current) backup();
        else dropBackup();
        setStatus(dirty.current ? "pending" : "saved");
        void callbacks.current.onSaved?.();
      };
      const result = await callbacks.current.save(body, base, id);
      if (result.ok) {
        saved(result.data);
        return;
      }
      if (result.code === staleCode) {
        backup();
        const server = await callbacks.current.fetchLatest();
        // Lượt trước đã ghi xong nhưng mất câu trả lời: không phải xung đột.
        if (server && JSON.stringify(server.value) === json) {
          saved(server);
          return;
        }
        // Giữ nguyên bản đang soạn (kể cả phần gõ thêm lúc đang lưu); không
        // tự lưu tiếp cho tới khi người dùng chọn bản.
        seen.current = server;
        dirty.current = false;
        dirtySince.current = null;
        backup();
        setStatus("conflict");
        if (mounted.current) toast.info(t("autosaveConflictToast"));
        return;
      }
      // Lỗi mạng/máy chủ: giữ thay đổi (bộ nhớ + bản sao trên máy); lần sửa
      // tiếp theo, `retry`, `flush` hoặc lúc rời màn sẽ gửi lại.
      dirty.current = true;
      dirtySince.current ??= Date.now();
      rejected.current = isCorrectableSaveError(result.code);
      const keep = rejected.current || isTransientSaveError(result.code);
      const kept = keep && backup();
      if (!keep) dropBackup();
      setStatus("error");
      toast.error(errorText(result.code), {
        description:
          backupKey && keep
            ? t(kept ? "autosaveKeptOnDevice" : "autosaveNotKept")
            : undefined,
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
      rejected.current = false;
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
   * Xử lý xung đột: `mine` ghi bản đang soạn lên đúng phiên bản server đã báo
   * cho người dùng — server đổi thêm sau đó thì lại xung đột và hỏi lại, không
   * ghi đè bản chưa được báo; `server` bỏ bản đang soạn, dùng bản server.
   */
  const resolve = useCallback(
    async (choice: "mine" | "server") => {
      const fresh =
        (choice === "mine" && seen.current) ||
        (await callbacks.current.fetchLatest());
      if (!fresh) {
        toast.error(errorText("NETWORK_ERROR"));
        return false;
      }
      savedJson.current = JSON.stringify(fresh.value);
      latest.current.version = fresh.version;
      latest.current.generation = fresh.generation;
      seen.current = null;
      rejected.current = false;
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
    while (inflight.current) await inflight.current;
    // Gõ thêm trong lúc chờ: lưu nốt một lượt nữa rồi mới trả lời.
    if (dirty.current && !settledOnFailure(statusRef)) {
      if (timer.current) clearTimeout(timer.current);
      await persist();
    }
    return !dirty.current && !settledOnFailure(statusRef);
  }, [persist]);

  /**
   * Chạy lệnh xóa/bỏ bản nháp: chờ lượt lưu đang chạy, không gửi thêm lượt nào
   * trong lúc lệnh chạy. Thành công thì bỏ luôn phần chưa lưu; lỗi thì giữ
   * nguyên để người dùng xử lý tiếp.
   */
  const discardWith = useCallback(
    async <R>(command: () => Promise<ApiResult<R>>) => {
      held.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      while (inflight.current) await inflight.current;
      const result = await command();
      held.current = false;
      if (result.ok) {
        dirty.current = false;
        dirtySince.current = null;
        dropBackup();
        setStatus(null);
      } else if (dirty.current && !settledOnFailure(statusRef)) schedule();
      return result;
    },
    [dropBackup, schedule, setStatus],
  );

  /**
   * Gắn vào khung chứa các ô nhập: rời khung (bấm ra ngoài, chuyển sang phần
   * khác) thì lưu ngay; chuyển giữa các ô trong cùng khung vẫn chờ nhịp gõ.
   */
  const onBlur = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      if (focusLeftContainer(event) && dirty.current && !rejected.current)
        void flush();
    },
    [flush],
  );

  // Bản server mới hơn (tab/thiết bị khác vừa lưu): áp khi đang không soạn dở.
  const remoteRef = useRef(remote);
  useEffect(() => {
    remoteRef.current = remote;
  });
  const remoteVersion = remote?.version ?? -1;
  const remoteGeneration = remote?.generation;
  useEffect(() => {
    const next = remoteRef.current;
    if (
      !next ||
      (next.generation === latest.current.generation &&
        next.version <= latest.current.version)
    )
      return;
    if (
      dirty.current ||
      inflight.current ||
      timer.current ||
      statusRef.current === "conflict" ||
      statusRef.current === "error"
    )
      return;
    latest.current = { ...next };
    savedJson.current = JSON.stringify(next.value);
    setValue(next.value);
  }, [remoteVersion, remoteGeneration]);

  // Khôi phục từ bản sao trên máy: báo một lần, cùng phiên bản thì lưu tiếp.
  const restored = useRef(false);
  useEffect(() => {
    if (!boot || restored.current) return;
    restored.current = true;
    if (boot.conflict) toast.info(t("autosaveConflictToast"));
    else {
      toast.info(t("autosaveRestored"));
      if (!boot.rejected) schedule();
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
    mounted.current = true;
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current || inflight.current || statusRef.current === "conflict")
        event.preventDefault();
    };
    // Ẩn tab / khóa máy / chuyển app trên điện thoại: lưu ngay, vì trình duyệt
    // có thể đóng trang mà không báo beforeunload.
    const hidden = () => {
      if (
        document.visibilityState === "hidden" &&
        dirty.current &&
        !rejected.current
      )
        void actions.current.flush();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      mounted.current = false;
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hidden);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      // Kể cả phần vừa lỗi: thử gửi lần cuối; không được thì bản sao trên máy
      // còn đó cho lần mở sau.
      if (dirty.current && !rejected.current) void actions.current.persist();
    };
  }, []);

  return {
    value,
    update,
    flush,
    retry,
    resolve,
    discardWith,
    onBlur,
    status,
    /** Phiên bản server làm gốc cho lần ghi tiếp (sao chép, dùng mẫu). */
    version: () => latest.current.version,
    generation: () => latest.current.generation,
    /** Chưa lưu được mà máy cũng không giữ được bản sao: đóng trang là mất. */
    unprotected: unprotected && (status === "error" || status === "conflict"),
    saving: status === "pending" || status === "saving",
    conflict: status === "conflict",
  };
}
