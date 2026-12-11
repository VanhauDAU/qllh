"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type { BoardStudent, FeedbackContent } from "./types";

const AUTOSAVE_MS = 800;

/**
 * `conflict`: server báo FEEDBACK_STALE (sửa ở tab/thiết bị khác). Bản đang
 * soạn được GIỮ, không tự ghi đè bản người khác; giáo viên chọn giữ bản của
 * mình (ghi lên phiên bản mới) hoặc dùng bản đã lưu.
 */
export type SaveStatus = "pending" | "saving" | "saved" | "error" | "conflict";
type Local = FeedbackContent & {
  /** Phiên bản server làm gốc cho lần lưu tiếp theo (`expectedVersion`). */
  version: number;
  status: SaveStatus;
};

/** Còn thay đổi chưa chắc chắn nằm trên server. */
const UNSYNCED: ReadonlySet<SaveStatus> = new Set([
  "pending",
  "saving",
  "error",
  "conflict",
]);

/**
 * Tự lưu bản nháp nhận xét của từng học viên (một buổi). Không đổi quy tắc:
 * service kiểm tra `expectedVersion`; lệch phiên bản → giữ bản đang soạn ở
 * trạng thái `conflict` và tải lại bản server để giáo viên chọn.
 * Đổi buổi/tab (unmount) thì gửi ngay các thay đổi còn chờ thay vì bỏ timer;
 * rời/tải lại trang khi còn thay đổi chưa lưu thì trình duyệt hỏi lại.
 */
export function useFeedbackDrafts(lessonId: string, refetch: () => unknown) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [local, setLocal] = useState<Record<string, Local>>({});
  const latest = useRef(local);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Map<string, Promise<void>>());
  /** Có thay đổi chưa gửi lên server. */
  const dirty = useRef(new Set<string>());

  const write = useCallback((next: Record<string, Local>) => {
    latest.current = next;
    setLocal(next);
  }, []);

  const persist = useCallback(
    async (id: string): Promise<void> => {
      timers.current.delete(id);
      const running = inflight.current.get(id);
      if (running) await running;
      const entry = latest.current[id];
      if (!entry || !dirty.current.has(id)) return;
      dirty.current.delete(id);
      const task = (async () => {
        write({ ...latest.current, [id]: { ...entry, status: "saving" } });
        const result = await apiRequest<{ version: number }>(
          `/api/m04/lessons/${encodeURIComponent(lessonId)}/feedback/${encodeURIComponent(id)}`,
          {
            method: "PUT",
            body: {
              rating: entry.rating,
              tags: entry.tags,
              customTags: entry.customTags,
              message: entry.message,
              expectedVersion: entry.version,
            },
          },
        );
        const current = latest.current[id];
        if (!current) return;
        if (result.ok) {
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
          write({
            ...latest.current,
            [id]: { ...current, status: "conflict" },
          });
          toast.info(t("m04FbStaleToast"));
          await refetch();
          return;
        }
        // Lỗi mạng/máy chủ: giữ nội dung, đánh dấu còn phải lưu để `retry`
        // hoặc lần sửa tiếp theo gửi lại.
        dirty.current.add(id);
        write({ ...latest.current, [id]: { ...current, status: "error" } });
        toast.error(errorText(result.code));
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
        await persist(id);
    },
    [errorText, lessonId, refetch, t, write],
  );

  // Đổi buổi (component theo `key={lesson.id}`) hoặc rời tab: gửi ngay các
  // thay đổi còn trong debounce, không bỏ timer làm mất nội dung âm thầm.
  // Mỗi request mang đúng `lessonId` của hook này nên không ghi lẫn buổi.
  const persistRef = useRef(persist);
  useEffect(() => {
    persistRef.current = persist;
  }, [persist]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      const ids = [...pending.keys()];
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
      ids.forEach((id) => void persistRef.current(id));
    };
  }, []);

  // Rời/tải lại trang khi còn thay đổi chưa lưu: hỏi lại (không dựa vào
  // request lúc unload để bảo đảm lưu).
  const unsynced = Object.values(local).some((row) => UNSYNCED.has(row.status));
  useEffect(() => {
    if (!unsynced) return;
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [unsynced]);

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
      if (base?.status === "conflict") {
        // Đang xung đột: vẫn cho soạn tiếp nhưng chưa tự lưu, tránh ghi đè
        // bản người khác trước khi giáo viên chọn.
        write({ ...latest.current, [id]: { ...base, ...patch } });
        return;
      }
      dirty.current.add(id);
      write({
        ...latest.current,
        [id]: { ...start, ...patch, status: "pending" },
      });
      const old = timers.current.get(id);
      if (old) clearTimeout(old);
      timers.current.set(
        id,
        setTimeout(() => void persist(id), AUTOSAVE_MS),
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
  const flush = useCallback(async () => {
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
    await Promise.all([...ids].map((id) => persist(id)));
    await Promise.all([...inflight.current.values()]);
    return Object.values(latest.current).every(
      (row) => row.status !== "error" && row.status !== "conflict",
    );
  }, [persist]);

  /** Bỏ bản trên máy sau khi gửi (server đã có bản mới nhất). */
  const reset = useCallback(() => write({}), [write]);

  return {
    contentFor,
    update,
    flush,
    reset,
    retry,
    resolve,
    hasUnsynced: unsynced,
  };
}
