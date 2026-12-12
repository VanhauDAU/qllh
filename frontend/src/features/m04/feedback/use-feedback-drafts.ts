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
import { apiRequest, useErrorText } from "@/lib/api-client";
import {
  clearDraftBackup,
  isTransientSaveError,
  readDraftBackup,
  writeDraftBackup,
} from "@/lib/autosave/draft-backup";
import { autosaveDelay, focusLeftContainer } from "@/lib/autosave/timing";
import type { BoardStudent, FeedbackContent } from "./types";

/**
 * `conflict`: server báo FEEDBACK_STALE (sửa ở tab/thiết bị khác). Bản đang
 * soạn được GIỮ, không tự ghi đè bản người khác; giáo viên chọn giữ bản của
 * mình (ghi lên phiên bản mới) hoặc dùng bản đã lưu.
 */
export type SaveStatus = "pending" | "saving" | "saved" | "error" | "conflict";

/** Còn thay đổi chưa chắc chắn nằm trên server. */
const UNSYNCED: ReadonlySet<SaveStatus> = new Set([
  "pending",
  "saving",
  "error",
  "conflict",
]);
type Local = FeedbackContent & {
  /** Phiên bản server làm gốc cho lần lưu tiếp theo (`expectedVersion`). */
  version: number;
  status: SaveStatus;
};

/**
 * Tự lưu bản nháp nhận xét của từng học viên (một buổi) theo nhịp chung ở
 * `@/lib/autosave/timing.ts`. Không đổi quy tắc: service kiểm tra
 * `expectedVersion`; lệch phiên bản → giữ bản đang soạn ở trạng thái
 * `conflict` và tải lại bản server để giáo viên chọn (audit BUG-09).
 */
export function useFeedbackDrafts(lessonId: string, refetch: () => unknown) {
  const t = useTranslations();
  const errorText = useErrorText();
  const backupKey = `feedback:${lessonId}`;
  /**
   * Bản nháp chưa lên server từ lần mở trước (mất mạng rồi chuyển trang/đóng
   * tab): khôi phục ở trạng thái chờ lưu, gửi lại với phiên bản cũ — server đã
   * có bản mới hơn thì vào `conflict` như thường.
   */
  const [restored] = useState(() => {
    const backup = readDraftBackup<Record<string, Local>>(backupKey);
    if (!backup) return {} as Record<string, Local>;
    return Object.fromEntries(
      Object.entries(backup.value).map(([id, row]) => [
        id,
        { ...row, status: row.status === "conflict" ? "conflict" : "pending" },
      ]),
    ) as Record<string, Local>;
  });
  const [local, setLocal] = useState<Record<string, Local>>(restored);
  const latest = useRef(local);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Map<string, Promise<void>>());
  /** Có thay đổi chưa gửi lên server. */
  const dirty = useRef(
    new Set(
      Object.keys(restored).filter((id) => restored[id]!.status === "pending"),
    ),
  );
  /** Lúc bắt đầu có thay đổi chưa lưu, theo học viên (mốc tối đa khi gõ liên tục). */
  const dirtySince = useRef(new Map<string, number>());
  /** Nội dung đã lưu gần nhất, theo học viên — bỏ qua lần gửi không đổi gì. */
  const savedJson = useRef(new Map<string, string>());

  const write = useCallback(
    (next: Record<string, Local>) => {
      latest.current = next;
      setLocal(next);
      // Sao vào trình duyệt mọi bản chưa chắc nằm trên server.
      const unsynced = Object.fromEntries(
        Object.entries(next).filter(([, row]) => UNSYNCED.has(row.status)),
      );
      if (Object.keys(unsynced).length)
        writeDraftBackup(backupKey, unsynced, 0);
      else clearDraftBackup(backupKey);
    },
    [backupKey],
  );

  const persist = useCallback(
    async (id: string, quiet = false): Promise<void> => {
      timers.current.delete(id);
      const running = inflight.current.get(id);
      if (running) await running;
      const entry = latest.current[id];
      if (!entry || !dirty.current.has(id)) return;
      dirty.current.delete(id);
      dirtySince.current.delete(id);
      const body = {
        rating: entry.rating,
        tags: entry.tags,
        customTags: entry.customTags,
        message: entry.message,
      };
      const json = JSON.stringify(body);
      if (json === savedJson.current.get(id)) {
        // Gõ rồi xóa về đúng bản đã lưu: không cần gửi.
        write({ ...latest.current, [id]: { ...entry, status: "saved" } });
        return;
      }
      const task = (async () => {
        write({ ...latest.current, [id]: { ...entry, status: "saving" } });
        const result = await apiRequest<{ version: number }>(
          `/api/m04/lessons/${encodeURIComponent(lessonId)}/feedback/${encodeURIComponent(id)}`,
          {
            method: "PUT",
            body: { ...body, expectedVersion: entry.version },
          },
        );
        const current = latest.current[id];
        if (!current) return;
        if (result.ok) {
          savedJson.current.set(id, json);
          write({
            ...latest.current,
            [id]: {
              ...current,
              version: result.data.version,
              status: dirty.current.has(id) ? "pending" : "saved",
            },
          });
          return;
        }
        if (result.code === "FEEDBACK_STALE") {
          // Giữ nguyên nội dung đang soạn (kể cả phần gõ thêm lúc đang lưu);
          // không tự lưu tiếp cho tới khi giáo viên chọn.
          dirty.current.delete(id);
          dirtySince.current.delete(id);
          savedJson.current.delete(id);
          write({
            ...latest.current,
            [id]: { ...current, status: "conflict" },
          });
          if (!quiet) toast.info(t("m04FbStaleToast"));
          await refetch();
          return;
        }
        // Giữ thay đổi: lần sửa tiếp theo (hoặc flush) gửi lại, không tự lặp.
        dirty.current.add(id);
        if (!dirtySince.current.has(id)) dirtySince.current.set(id, Date.now());
        write({ ...latest.current, [id]: { ...current, status: "error" } });
        // Lỗi không gửi lại được (hết quyền, buổi đã khóa…): không giữ bản sao
        // để lần mở sau khỏi thử lại mãi; bản trong màn hình vẫn còn.
        if (!isTransientSaveError(result.code)) {
          const rest = {
            ...readDraftBackup<Record<string, Local>>(backupKey)?.value,
          };
          delete rest[id];
          if (Object.keys(rest).length) writeDraftBackup(backupKey, rest, 0);
          else clearDraftBackup(backupKey);
        }
        if (!quiet) toast.error(errorText(result.code));
      })();
      inflight.current.set(id, task);
      await task;
      inflight.current.delete(id);
      // Có sửa thêm trong lúc lưu: lưu tiếp với phiên bản mới (trừ khi vừa
      // lỗi/xung đột — chờ giáo viên thử lại hoặc chọn bản).
      const status = latest.current[id]?.status;
      if (
        dirty.current.has(id) &&
        !timers.current.has(id) &&
        status !== "error" &&
        status !== "conflict"
      )
        await persist(id, quiet);
    },
    [backupKey, errorText, lessonId, refetch, t, write],
  );

  /** Nội dung đang hiệu lực: bản đang sửa trên máy, nếu không thì bản server. */
  const contentFor = useCallback(
    (
      student: BoardStudent,
    ): FeedbackContent & { status: SaveStatus | null } => {
      const mine = local[student.membershipId];
      if (
        mine &&
        (mine.status !== "saved" || mine.version >= student.feedback.version)
      )
        return mine;
      const { rating, tags, customTags, message } = student.feedback;
      return { rating, tags, customTags, message, status: null };
    },
    [local],
  );

  const update = useCallback(
    (student: BoardStudent, patch: Partial<FeedbackContent>) => {
      const id = student.membershipId;
      const base = latest.current[id];
      const usable =
        base &&
        (base.status !== "saved" || base.version >= student.feedback.version);
      const start: Local = usable
        ? base
        : {
            rating: student.feedback.rating,
            tags: student.feedback.tags,
            customTags: student.feedback.customTags,
            message: student.feedback.message,
            version: student.feedback.version,
            status: "saved",
          };
      if (!usable) {
        const { rating, tags, customTags, message } = student.feedback;
        savedJson.current.set(
          id,
          JSON.stringify({ rating, tags, customTags, message }),
        );
      }
      if (base?.status === "conflict") {
        // Đang xung đột: vẫn cho soạn tiếp nhưng chưa tự lưu, tránh ghi đè
        // bản người khác trước khi giáo viên chọn.
        write({ ...latest.current, [id]: { ...base, ...patch } });
        return;
      }
      dirty.current.add(id);
      const since = dirtySince.current.get(id) ?? Date.now();
      dirtySince.current.set(id, since);
      write({
        ...latest.current,
        [id]: { ...start, ...patch, status: "pending" },
      });
      const old = timers.current.get(id);
      if (old) clearTimeout(old);
      timers.current.set(
        id,
        setTimeout(() => void persist(id), autosaveDelay(since, Date.now())),
      );
    },
    [persist, write],
  );

  /** Thử lưu lại bản bị lỗi mạng/máy chủ. */
  const retry = useCallback(
    (student: BoardStudent) => {
      const id = student.membershipId;
      if (!latest.current[id]) return;
      dirty.current.add(id);
      void persist(id);
    },
    [persist],
  );

  /**
   * Xử lý xung đột: `mine` ghi bản đang soạn lên phiên bản server mới nhất
   * (giáo viên đã thấy bản kia và chủ động chọn); `server` bỏ bản đang soạn.
   */
  const resolve = useCallback(
    (student: BoardStudent, choice: "mine" | "server") => {
      const id = student.membershipId;
      const entry = latest.current[id];
      if (!entry) return;
      if (choice === "server") {
        dirty.current.delete(id);
        const next = { ...latest.current };
        delete next[id];
        write(next);
        return;
      }
      write({
        ...latest.current,
        [id]: {
          ...entry,
          version: student.feedback.version,
          status: "pending",
        },
      });
      dirty.current.add(id);
      void persist(id);
    },
    [persist, write],
  );

  /**
   * Lưu ngay mọi thay đổi đang chờ (trước khi gửi). Trả về false nếu còn lỗi
   * hoặc xung đột chưa xử lý — khi đó không gửi nhận xét.
   */
  const flush = useCallback(
    async (quiet = false) => {
      const ids = new Set(
        [...timers.current.keys(), ...dirty.current].filter(
          (id) => latest.current[id]?.status !== "conflict",
        ),
      );
      ids.forEach((id) => {
        const timer = timers.current.get(id);
        if (timer) clearTimeout(timer);
        timers.current.delete(id);
      });
      await Promise.all([...ids].map((id) => persist(id, quiet)));
      await Promise.all([...inflight.current.values()]);
      return Object.values(latest.current).every(
        (row) => row.status !== "error" && row.status !== "conflict",
      );
    },
    [persist],
  );

  /**
   * Gắn vào khung soạn nhận xét: rời khung (chọn học viên khác, bấm ra ngoài)
   * thì lưu ngay; chuyển giữa các ô trong khung vẫn chờ nhịp gõ.
   */
  const onBlur = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      if (focusLeftContainer(event) && dirty.current.size) void flush();
    },
    [flush],
  );

  // Nháp khôi phục từ máy: báo một lần rồi gửi lại ngay.
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current || !Object.keys(restored).length) return;
    announced.current = true;
    toast.info(t("autosaveRestored"));
    [...dirty.current].forEach((id) => void persist(id));
  }, [persist, restored, t]);

  // Ẩn tab / chuyển app: lưu ngay. Rời màn (đổi tab lớp, đổi buổi): lưu nốt
  // phần đang chờ thay vì bỏ. Đóng trang lúc chưa lưu: trình duyệt cảnh báo.
  // Đăng ký một lần (hàm đọc qua ref) để cleanup chỉ chạy khi rời màn thật.
  const actions = useRef({ flush, persist });
  useEffect(() => {
    actions.current = { flush, persist };
  });
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      const conflicted = Object.values(latest.current).some(
        (row) => row.status === "conflict",
      );
      if (dirty.current.size || inflight.current.size || conflicted)
        event.preventDefault();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden" && dirty.current.size)
        void actions.current.flush();
    };
    const pending = timers.current;
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", hidden);
      const ids = [...pending.keys()];
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
      ids.forEach((id) => void actions.current.persist(id));
    };
  }, []);

  /** Bỏ bản trên máy sau khi gửi (server đã có bản mới nhất). */
  const reset = useCallback(() => write({}), [write]);

  return {
    contentFor,
    update,
    flush,
    onBlur,
    reset,
    retry,
    resolve,
    hasConflict: Object.values(local).some((row) => row.status === "conflict"),
    hasUnsynced: Object.values(local).some((row) => UNSYNCED.has(row.status)),
  };
}
