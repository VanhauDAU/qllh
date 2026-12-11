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
import { autosaveDelay, focusLeftContainer } from "../shared/autosave-timing";
import type { BoardStudent, FeedbackContent } from "./types";

export type SaveStatus = "pending" | "saving" | "saved" | "error";
type Local = FeedbackContent & {
  /** Phiên bản server làm gốc cho lần lưu tiếp theo (`expectedVersion`). */
  version: number;
  status: SaveStatus;
};

/**
 * Tự lưu bản nháp nhận xét của từng học viên (một buổi) theo nhịp chung ở
 * `shared/autosave-timing.ts`. Không đổi quy tắc: service kiểm tra
 * `expectedVersion`; lệch phiên bản → tải lại bản mới.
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
  /** Lúc bắt đầu có thay đổi chưa lưu, theo học viên (mốc tối đa khi gõ liên tục). */
  const dirtySince = useRef(new Map<string, number>());
  /** Nội dung đã lưu gần nhất, theo học viên — bỏ qua lần gửi không đổi gì. */
  const savedJson = useRef(new Map<string, string>());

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
          dirty.current.delete(id);
          savedJson.current.delete(id);
          const next = { ...latest.current };
          delete next[id];
          write(next);
          toast.info(t("m04FbStaleToast"));
          await refetch();
          return;
        }
        // Giữ thay đổi: lần sửa tiếp theo (hoặc flush) gửi lại, không tự lặp.
        dirty.current.add(id);
        if (!dirtySince.current.has(id)) dirtySince.current.set(id, Date.now());
        write({ ...latest.current, [id]: { ...current, status: "error" } });
        toast.error(errorText(result.code));
      })();
      inflight.current.set(id, task);
      await task;
      inflight.current.delete(id);
      // Có sửa thêm trong lúc lưu: lưu tiếp với phiên bản mới (trừ khi vừa lỗi).
      if (
        dirty.current.has(id) &&
        !timers.current.has(id) &&
        latest.current[id]?.status !== "error"
      )
        await persist(id);
    },
    [errorText, lessonId, refetch, t, write],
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

  /** Lưu ngay mọi thay đổi đang chờ (trước khi gửi). Trả về false nếu còn lỗi. */
  const flush = useCallback(async () => {
    const ids = new Set([...timers.current.keys(), ...dirty.current]);
    ids.forEach((id) => {
      const timer = timers.current.get(id);
      if (timer) clearTimeout(timer);
      timers.current.delete(id);
    });
    await Promise.all([...ids].map((id) => persist(id)));
    await Promise.all([...inflight.current.values()]);
    return Object.values(latest.current).every((row) => row.status !== "error");
  }, [persist]);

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

  // Ẩn tab / chuyển app: lưu ngay. Rời màn (đổi tab lớp, đổi buổi): lưu nốt
  // phần đang chờ thay vì bỏ. Đóng trang lúc chưa lưu: trình duyệt cảnh báo.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current.size || inflight.current.size) event.preventDefault();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden" && dirty.current.size)
        void flush();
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
      ids.forEach((id) => void persist(id));
    };
  }, [flush, persist]);

  /** Bỏ bản trên máy sau khi gửi (server đã có bản mới nhất). */
  const reset = useCallback(() => write({}), [write]);

  const statuses = Object.values(local).map((row) => row.status);
  return {
    contentFor,
    update,
    flush,
    onBlur,
    reset,
    hasUnsynced: statuses.some((s) => s === "pending" || s === "saving"),
  };
}
