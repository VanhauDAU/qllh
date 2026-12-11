"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type { BoardStudent, FeedbackContent } from "./types";

const AUTOSAVE_MS = 800;

export type SaveStatus = "pending" | "saving" | "saved" | "error";
type Local = FeedbackContent & {
  /** Phiên bản server làm gốc cho lần lưu tiếp theo (`expectedVersion`). */
  version: number;
  status: SaveStatus;
};

/**
 * Tự lưu bản nháp nhận xét của từng học viên (một buổi). Không đổi quy tắc:
 * service kiểm tra `expectedVersion`; lệch phiên bản → tải lại bản mới.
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

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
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
          dirty.current.delete(id);
          const next = { ...latest.current };
          delete next[id];
          write(next);
          toast.info(t("m04FbStaleToast"));
          await refetch();
          return;
        }
        write({ ...latest.current, [id]: { ...current, status: "error" } });
        toast.error(errorText(result.code));
      })();
      inflight.current.set(id, task);
      await task;
      inflight.current.delete(id);
      // Có sửa thêm trong lúc lưu: lưu tiếp với phiên bản mới.
      if (dirty.current.has(id) && !timers.current.has(id)) await persist(id);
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

  /** Bỏ bản trên máy sau khi gửi (server đã có bản mới nhất). */
  const reset = useCallback(() => write({}), [write]);

  const statuses = Object.values(local).map((row) => row.status);
  return {
    contentFor,
    update,
    flush,
    reset,
    hasUnsynced: statuses.some((s) => s === "pending" || s === "saving"),
  };
}
