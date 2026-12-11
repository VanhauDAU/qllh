"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { attendanceNeedsReason } from "@qllh/domain/client";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import {
  clearDraftBackup,
  isTransientSaveError,
  listDraftBackups,
  writeDraftBackup,
} from "@/lib/autosave/draft-backup";
import {
  buildSaveEntries,
  serverDraft,
  type Entry,
  type GridLesson,
  type GridRow,
} from "./grid-logic";

type LocalDraft = { version: number; entries: Record<string, Entry> };
export type CorrectionInput = {
  attendanceId: string;
  lesson: GridLesson;
  status: Entry["status"];
  lateMinutes: number | null;
  studentNote: string | null;
  reason: string;
  historicalAdjustment: boolean;
};

const AUTOSAVE_MS = 600;
/** Bản sao nháp điểm danh trên máy, theo buổi (`@/lib/autosave/draft-backup`). */
const BACKUP_PREFIX = "attendance:";
const backupKey = (lessonId: string) => `${BACKUP_PREFIX}${lessonId}`;

/** Nháp chưa lên server từ lần trước (mất mạng rồi chuyển trang/đóng tab). */
function restoreBackups(): Record<string, LocalDraft> {
  return Object.fromEntries(
    listDraftBackups<Record<string, Entry>>(BACKUP_PREFIX).map(
      ({ key, backup }) => [
        key.slice(BACKUP_PREFIX.length),
        { version: backup.baseVersion, entries: backup.value },
      ],
    ),
  );
}

/**
 * Bộ xử lý điểm danh DÙNG CHUNG (ADR 0013, luồng chuẩn) cho tab Điểm danh
 * (chế độ Bảng) và tab Nhận xét — không màn hình nào tự viết logic ghi điểm
 * danh riêng. Không đổi quy tắc M03:
 * - mặc định Có mặt (đơn báo vắng đã duyệt → Vắng có phép); chỉ ô giáo viên
 *   đổi khác mặc định mới đi vào `AttendanceDraft` (tự lưu);
 * - lưu buổi: gửi đủ roster (ô chưa đổi lấy mặc định) qua
 *   `POST /lessons/[id]/attendance` — buổi đã diễn ra luôn lưu được;
 * - ô đã lưu: sửa qua `POST /attendance/[id]/correct`, bắt buộc lý do.
 *
 * Nháp chưa lên server được sao vào trình duyệt; mở lại thì khôi phục và gửi
 * lại với `basedOnVersion` cũ (server đã đổi thì báo lệch, nháp bị bỏ như cũ).
 */
export function useAttendanceEditing(refetch: () => unknown) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [local, setLocal] =
    useState<Record<string, LocalDraft>>(restoreBackups);
  const [dirty, setDirty] = useState<ReadonlySet<string>>(
    () => new Set(Object.keys(local)),
  );
  const [savingLessons, setSavingLessons] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(local);
  useEffect(() => {
    latest.current = local;
  });
  const draftFor = useCallback(
    (lesson: GridLesson): Record<string, Entry> => {
      const mine = local[lesson.id];
      if (mine && mine.version === lesson.attendanceVersion)
        return mine.entries;
      return serverDraft(lesson);
    },
    [local],
  );

  const persist = useCallback(
    async (lessonId: string) => {
      timers.current.delete(lessonId);
      const draft = latest.current[lessonId];
      if (!draft) return;
      const result = await apiRequest(
        `/api/m03/lessons/${lessonId}/attendance/draft`,
        {
          method: "PUT",
          body: {
            basedOnVersion: draft.version,
            entries: Object.values(draft.entries),
          },
        },
      );
      if (!result.ok) {
        // Giữ cờ "đang dở": nháp chưa lên server, không để làm mới ngầm ghi
        // đè; lần sửa tiếp theo sẽ gửi lại. Lỗi không gửi lại được thì bỏ
        // bản sao trên máy.
        if (!isTransientSaveError(result.code))
          clearDraftBackup(backupKey(lessonId));
        toast.error(errorText(result.code));
        return;
      }
      // Chỉ bỏ cờ "đang dở" khi không có thay đổi mới trong lúc gửi.
      if (latest.current[lessonId] === draft) {
        clearDraftBackup(backupKey(lessonId));
        setDirty((prev) => {
          const next = new Set(prev);
          next.delete(lessonId);
          return next;
        });
      }
    },
    [errorText],
  );

  // Đổi tab/buổi (unmount): gửi ngay nháp còn trong debounce thay vì bỏ
  // timer làm mất thay đổi âm thầm.
  const persistRef = useRef(persist);
  useEffect(() => {
    persistRef.current = persist;
  }, [persist]);
  useEffect(() => {
    const pending = timers.current;
    // Nháp khôi phục từ máy: gửi lại ngay.
    Object.keys(latest.current).forEach((id) => {
      if (!pending.has(id))
        pending.set(
          id,
          setTimeout(() => void persistRef.current(id), 0),
        );
    });
    return () => {
      const ids = [...pending.keys()];
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
      ids.forEach((id) => void persistRef.current(id));
    };
  }, []);

  /** Đặt/bỏ dấu nháp của một học viên trong một buổi. */
  const setMark = useCallback(
    (lesson: GridLesson, membershipId: string, entry: Entry | null) => {
      setLocal((prev) => {
        const base =
          prev[lesson.id]?.version === lesson.attendanceVersion
            ? prev[lesson.id]!.entries
            : serverDraft(lesson);
        const entries = { ...base };
        if (entry) entries[membershipId] = entry;
        else delete entries[membershipId];
        const next = {
          ...prev,
          [lesson.id]: { version: lesson.attendanceVersion, entries },
        };
        latest.current = next;
        writeDraftBackup(
          backupKey(lesson.id),
          entries,
          lesson.attendanceVersion,
        );
        return next;
      });
      setDirty((prev) => new Set(prev).add(lesson.id));
      const old = timers.current.get(lesson.id);
      if (old) clearTimeout(old);
      timers.current.set(
        lesson.id,
        setTimeout(() => void persist(lesson.id), AUTOSAVE_MS),
      );
    },
    [persist],
  );

  /** Ghi nhiều dấu cùng lúc (ví dụ "Có mặt tất cả"). */
  const setMarks = useCallback(
    (lesson: GridLesson, entries: Entry[]) => {
      entries.forEach((entry) => setMark(lesson, entry.membershipId, entry));
    },
    [setMark],
  );

  const dropLocal = (lessonId: string) => {
    clearDraftBackup(backupKey(lessonId));
    setLocal((prev) => {
      const next = { ...prev };
      delete next[lessonId];
      latest.current = next;
      return next;
    });
  };

  /** Lưu chính thức một buổi (đủ roster). Trả về true khi thành công. */
  const saveLesson = useCallback(
    async (
      lesson: GridLesson,
      rows: readonly GridRow[],
      lessonIndex: number,
      {
        silent = false,
        classStatus,
      }: {
        silent?: boolean;
        /**
         * Lớp đã kết thúc: server bắt buộc lý do cho mọi lần ghi điểm danh.
         * Theo quyết định không hỏi lý do ở lưới (12/12/2026), gửi lý do chuẩn
         * để lịch sử vẫn ghi rõ đây là lần ghi sau khi lớp kết thúc.
         */
        classStatus?: string;
      } = {},
    ) => {
      const entries = buildSaveEntries(rows, lessonIndex, draftFor(lesson));
      const pending = timers.current.get(lesson.id);
      if (pending) {
        clearTimeout(pending);
        timers.current.delete(lesson.id);
      }
      setSavingLessons((prev) => new Set(prev).add(lesson.id));
      const result = await apiRequest(
        `/api/m03/lessons/${lesson.id}/attendance`,
        {
          body: {
            expectedAttendanceVersion: lesson.attendanceVersion,
            entries,
            reason:
              classStatus && attendanceNeedsReason(classStatus)
                ? t("m03GridCompletedReason")
                : undefined,
          },
        },
      );
      setSavingLessons((prev) => {
        const next = new Set(prev);
        next.delete(lesson.id);
        return next;
      });
      const clean = () =>
        setDirty((prev) => {
          const next = new Set(prev);
          next.delete(lesson.id);
          return next;
        });
      if (!result.ok) {
        if (result.code === "ATTENDANCE_STALE") {
          toast.info(t("m03GridStale"));
          clean();
          dropLocal(lesson.id);
          await refetch();
          return false;
        }
        // Lỗi mạng/máy chủ: GIỮ cờ "đang dở" (không để làm mới realtime ghi
        // đè các dấu chưa lưu) và gửi lại nháp — timer tự lưu vừa bị hủy ở
        // trên nên nếu không gửi lại, nháp chỉ còn trong bộ nhớ.
        toast.error(errorText(result.code));
        if (latest.current[lesson.id]) void persist(lesson.id);
        return false;
      }
      clean();
      dropLocal(lesson.id);
      if (!silent) toast.success(t("m03GridSavedToast", { code: lesson.code }));
      await refetch();
      return true;
    },
    [draftFor, errorText, persist, refetch, t],
  );

  /**
   * Sửa một ô đã lưu. Trả về `"historical"` khi server đòi xác nhận sửa lịch
   * sử, `true` khi xong, `false` khi lỗi khác (đã báo lỗi).
   */
  const correct = useCallback(
    async (input: CorrectionInput): Promise<boolean | "historical"> => {
      const result = await apiRequest(
        `/api/m03/attendance/${input.attendanceId}/correct`,
        {
          body: {
            status: input.status,
            lateMinutes: input.status === "LATE" ? input.lateMinutes : null,
            studentNote: input.studentNote?.trim() ? input.studentNote : null,
            reason: input.reason.trim(),
            historicalAdjustment: input.historicalAdjustment || undefined,
            expectedAttendanceVersion: input.lesson.attendanceVersion,
          },
        },
      );
      if (!result.ok) {
        if (
          result.code === "CORRECTION_REASON_REQUIRED" &&
          result.details?.historical
        )
          return "historical";
        if (result.code === "ATTENDANCE_STALE") {
          toast.info(t("m03GridStale"));
          await refetch();
        } else toast.error(errorText(result.code));
        return false;
      }
      toast.success(t("m03GridCorrected"));
      await refetch();
      return true;
    },
    [errorText, refetch, t],
  );

  return {
    draftFor,
    setMark,
    setMarks,
    saveLesson,
    correct,
    /** Còn dấu nháp chưa gửi lên server: tạm dừng tự làm mới realtime. */
    hasUnsynced: dirty.size > 0,
    savingLessons,
  };
}
