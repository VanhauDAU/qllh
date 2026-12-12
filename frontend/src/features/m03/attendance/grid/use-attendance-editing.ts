"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { attendanceNeedsReason } from "@qllh/domain/client";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import {
  clearDraftBackup,
  isTransientSaveError,
  readDraftBackup,
  writeDraftBackup,
} from "@/lib/autosave/draft-backup";
import {
  changedIds,
  draftKey,
  keptKey,
  mergeMarks,
  remoteDraft,
  type KeptMarks,
  type LocalDraft,
  type Marks,
  type RemoteDraft,
} from "../draft-merge";
import { useMarkLabel } from "./attendance-history";
import {
  buildSaveEntries,
  conflictItems,
  serverDraft,
  type ConflictItem,
  type Entry,
  type GridLesson,
  type GridRow,
} from "./grid-logic";

type ById<T> = Record<string, T>;

export type CorrectionInput = {
  attendanceId: string;
  lesson: GridLesson;
  status: Entry["status"];
  lateMinutes: number | null;
  earlyLeaveMinutes?: number | null;
  studentNote: string | null;
  reason: string;
  historicalAdjustment: boolean;
};

export type LessonConflict = {
  /** `draft`: hai nơi cùng chấm nháp; `saved`: nơi khác đã lưu chính thức. */
  kind: "draft" | "saved";
  items: ConflictItem[];
};

const AUTOSAVE_MS = 600;
/** Số lần tự gộp rồi gửi lại liên tiếp trước khi coi là lỗi. */
const MERGE_RETRIES = 3;
function without<T>(map: ById<T>, id: string) {
  const next = { ...map };
  delete next[id];
  return next;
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
 * Nhiều thiết bị cùng chấm (AUD3-01, AUD3-02):
 * - mỗi buổi chỉ gửi một request nháp tại một thời điểm, kèm phiên bản nháp;
 * - thiết bị khác vừa lưu nháp: gộp theo từng học viên rồi gửi lại. Cùng một ô
 *   mà hai nơi chấm khác nhau thì dừng tự lưu, giáo viên chọn (`conflictFor`);
 * - buổi vừa được lưu chính thức ở nơi khác: ô chưa lưu được giữ lại để giáo
 *   viên áp dụng hoặc bỏ, không xóa âm thầm;
 * - `lessons` là dữ liệu server vừa trả: bản sao trên máy chỉ khôi phục cho
 *   buổi có trong đó (còn quyền xem).
 */
export function useAttendanceEditing(
  refetch: () => unknown,
  lessons: readonly GridLesson[] | undefined,
) {
  const t = useTranslations();
  const errorText = useErrorText();
  const markLabel = useMarkLabel();
  const [local, setLocal] = useState<ById<LocalDraft>>({});
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  const [remote, setRemote] = useState<ById<RemoteDraft>>({});
  const [kept, setKept] = useState<ById<KeptMarks>>({});
  const [savingLessons, setSavingLessons] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Map<string, Promise<boolean>>());
  // Bản mới nhất cho các hàm bất đồng bộ (state chỉ để vẽ).
  const latest = useRef(local);
  const dirtyRef = useRef(new Set<string>());
  const remoteRef = useRef(remote);
  const keptRef = useRef(kept);

  const putLocal = useCallback((id: string, draft: LocalDraft | null) => {
    latest.current = draft
      ? { ...latest.current, [id]: draft }
      : without(latest.current, id);
    setLocal(latest.current);
  }, []);
  const putRemote = useCallback((id: string, draft: RemoteDraft | null) => {
    remoteRef.current = draft
      ? { ...remoteRef.current, [id]: draft }
      : without(remoteRef.current, id);
    setRemote(remoteRef.current);
  }, []);
  const putKept = useCallback((id: string, marks: KeptMarks | null) => {
    keptRef.current = marks
      ? { ...keptRef.current, [id]: marks }
      : without(keptRef.current, id);
    setKept(keptRef.current);
    if (marks) writeDraftBackup(keptKey(id), marks, 0);
    else clearDraftBackup(keptKey(id));
  }, []);
  const markDirty = useCallback((id: string, value: boolean) => {
    if (value) dirtyRef.current.add(id);
    else dirtyRef.current.delete(id);
    setDirty(new Set(dirtyRef.current));
  }, []);
  const backup = useCallback((id: string) => {
    const draft = latest.current[id];
    if (draft) writeDraftBackup(draftKey(id), draft, draft.version);
  }, []);

  /** Nháp đang hiệu lực trên máy này, hoặc dựng từ nháp server. */
  const currentDraft = useCallback(
    (lesson: GridLesson, map: ById<LocalDraft>, unsynced: boolean) => {
      const mine = map[lesson.id];
      const serverVersion = lesson.draft?.version ?? 0;
      if (
        mine &&
        mine.version === lesson.attendanceVersion &&
        (unsynced || mine.draftVersion >= serverVersion)
      )
        return mine;
      const marks = serverDraft(lesson);
      return {
        version: lesson.attendanceVersion,
        draftVersion: serverVersion,
        base: marks,
        entries: marks,
      };
    },
    [],
  );
  const draftFor = useCallback(
    (lesson: GridLesson): Marks =>
      currentDraft(lesson, local, dirty.has(lesson.id)).entries,
    [currentDraft, dirty, local],
  );

  /**
   * Buổi đã được lưu ở nơi khác nên nháp không gửi được nữa: chuyển các lựa
   * chọn chưa lưu sang `kept` (có bản sao trên máy) thay vì bỏ.
   */
  const keepUnsaved = useCallback(
    (id: string, ids: readonly string[]) => {
      const draft = latest.current[id];
      if (draft && ids.length)
        putKept(id, {
          version: draft.version,
          marks: {
            ...keptRef.current[id]?.marks,
            ...Object.fromEntries(
              ids.map((member) => [member, draft.entries[member] ?? null]),
            ),
          },
        });
      putLocal(id, null);
      putRemote(id, null);
      markDirty(id, false);
      clearDraftBackup(draftKey(id));
    },
    [markDirty, putKept, putLocal, putRemote],
  );

  /**
   * Thiết bị khác vừa lưu nháp: gộp theo từng học viên. Trả về false khi có ô
   * hai nơi chấm khác nhau — giữ nguyên bản trên máy, chờ giáo viên chọn.
   */
  const adoptRemote = useCallback(
    (id: string, theirs: RemoteDraft, choice?: "mine" | "server") => {
      const draft = latest.current[id];
      if (!draft) return true;
      const { merged, conflicts } = mergeMarks(
        draft.base,
        draft.entries,
        theirs.marks,
      );
      if (conflicts.length && !choice) {
        putRemote(id, theirs);
        return false;
      }
      if (choice === "server")
        conflicts.forEach((member) => {
          const mark = theirs.marks[member];
          if (mark) merged[member] = mark;
          else delete merged[member];
        });
      putRemote(id, null);
      putLocal(id, {
        ...draft,
        draftVersion: theirs.version,
        base: theirs.marks,
        entries: merged,
      });
      const unsynced = changedIds(theirs.marks, merged).length > 0;
      markDirty(id, unsynced);
      if (unsynced) backup(id);
      else clearDraftBackup(draftKey(id));
      return true;
    },
    [backup, markDirty, putLocal, putRemote],
  );

  const send = useCallback(
    async (lessonId: string, quiet = false) => {
      for (let attempt = 0; attempt <= MERGE_RETRIES; attempt += 1) {
        const draft = latest.current[lessonId];
        if (remoteRef.current[lessonId]) return false;
        if (!draft || !dirtyRef.current.has(lessonId)) return true;
        const result = await apiRequest<{ version: number }>(
          `/api/m03/lessons/${lessonId}/attendance/draft`,
          {
            method: "PUT",
            body: {
              basedOnVersion: draft.version,
              expectedDraftVersion: draft.draftVersion,
              entries: Object.values(draft.entries),
            },
          },
        );
        if (result.ok) {
          const now = latest.current[lessonId];
          if (!now) return false;
          const synced = now.entries === draft.entries;
          putLocal(lessonId, {
            ...now,
            draftVersion: result.data.version,
            base: draft.entries,
          });
          // Chỉ bỏ cờ "đang dở" khi không có thay đổi mới trong lúc gửi.
          if (synced) {
            clearDraftBackup(draftKey(lessonId));
            markDirty(lessonId, false);
          } else backup(lessonId);
          return synced;
        }
        if (result.code === "ATTENDANCE_DRAFT_STALE") {
          const theirs = remoteDraft(result.details, draft.version);
          if (adoptRemote(lessonId, theirs)) {
            if (!quiet && attempt === 0) toast.info(t("m03GridDraftMerged"));
            continue;
          }
          if (!quiet) toast.warning(t("m03ConflictToast"));
          return false;
        }
        if (result.code === "ATTENDANCE_STALE") {
          const now = latest.current[lessonId] ?? draft;
          keepUnsaved(lessonId, changedIds(now.base, now.entries));
          if (!quiet) toast.info(t("m03GridStale"));
          await refetch();
          return false;
        }
        // Giữ cờ "đang dở": nháp chưa lên server, không để làm mới ngầm ghi
        // đè; lần sửa tiếp theo sẽ gửi lại. Lỗi không gửi lại được thì bỏ
        // bản sao trên máy.
        if (!isTransientSaveError(result.code))
          clearDraftBackup(draftKey(lessonId));
        if (!quiet) toast.error(errorText(result.code));
        return false;
      }
      return false;
    },
    [
      adoptRemote,
      backup,
      errorText,
      keepUnsaved,
      markDirty,
      putLocal,
      refetch,
      t,
    ],
  );

  /** Gửi nháp, lần lượt từng request: request cũ không thể tới sau request mới. */
  const persist = useCallback(
    async (lessonId: string, quiet = false) => {
      const pending = timers.current.get(lessonId);
      if (pending) clearTimeout(pending);
      timers.current.delete(lessonId);
      const task = (inflight.current.get(lessonId) ?? Promise.resolve()).then(
        () => send(lessonId, quiet),
      );
      inflight.current.set(lessonId, task);
      const saved = await task;
      if (inflight.current.get(lessonId) === task)
        inflight.current.delete(lessonId);
      return saved;
    },
    [send],
  );

  /** Đẩy dấu đang chờ trước khi kết thúc buổi, kết quả hiện trong hộp thoại. */
  const flushLesson = async (id: string) =>
    (await persist(id, true)) && !keptRef.current[id];

  const schedule = useCallback(
    (lessonId: string, delay: number) => {
      const old = timers.current.get(lessonId);
      if (old) clearTimeout(old);
      timers.current.set(
        lessonId,
        setTimeout(() => void persist(lessonId), delay),
      );
    },
    [persist],
  );

  // Đổi tab/buổi (unmount): gửi ngay nháp còn trong debounce thay vì bỏ
  // timer làm mất thay đổi âm thầm.
  const persistRef = useRef(persist);
  useEffect(() => {
    persistRef.current = persist;
  }, [persist]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      const ids = [...pending.keys()];
      ids.forEach((id) => void persistRef.current(id));
    };
  }, []);

  // Khôi phục bản sao trên máy cho các buổi server vừa trả về (mỗi buổi một lần).
  const restored = useRef(new Set<string>());
  useEffect(() => {
    let count = 0;
    for (const lesson of lessons ?? []) {
      if (restored.current.has(lesson.id)) continue;
      restored.current.add(lesson.id);
      const keptBackup = readDraftBackup<KeptMarks>(keptKey(lesson.id));
      if (keptBackup) putKept(lesson.id, keptBackup.value);
      const saved = readDraftBackup<LocalDraft>(draftKey(lesson.id))?.value;
      if (!saved || latest.current[lesson.id]) continue;
      count += 1;
      putLocal(lesson.id, saved);
      if (saved.version !== lesson.attendanceVersion) {
        keepUnsaved(lesson.id, changedIds(saved.base, saved.entries));
        continue;
      }
      markDirty(lesson.id, true);
      schedule(lesson.id, 0);
    }
    if (count) toast.info(t("autosaveRestored"));
  }, [keepUnsaved, lessons, markDirty, putKept, putLocal, schedule, t]);

  /** Đặt/bỏ dấu nháp của một học viên trong một buổi. */
  const setMark = useCallback(
    (lesson: GridLesson, membershipId: string, entry: Entry | null) => {
      const id = lesson.id;
      const draft = currentDraft(
        lesson,
        latest.current,
        dirtyRef.current.has(id),
      );
      const entries = { ...draft.entries };
      if (entry) entries[membershipId] = entry;
      else delete entries[membershipId];
      putLocal(id, { ...draft, entries });
      markDirty(id, true);
      backup(id);
      // Đang chờ giáo viên chọn bản: vẫn cho chấm tiếp nhưng chưa tự lưu.
      if (!remoteRef.current[id]) schedule(id, AUTOSAVE_MS);
    },
    [backup, currentDraft, markDirty, putLocal, schedule],
  );

  /** Lưu chính thức một buổi (đủ roster). Trả về true khi thành công. */
  const saveLesson = useCallback(
    async (
      lesson: GridLesson,
      rows: readonly GridRow[],
      lessonIndex: number,
      {
        silent = false,
        quiet = false,
        classStatus,
      }: {
        silent?: boolean;
        /** Nơi gọi tự hiện kết quả trong hộp thoại. */
        quiet?: boolean;
        /**
         * Lớp đã kết thúc: server bắt buộc lý do cho mọi lần ghi điểm danh.
         * Theo quyết định không hỏi lý do ở lưới (12/12/2026), gửi lý do chuẩn
         * để lịch sử vẫn ghi rõ đây là lần ghi sau khi lớp kết thúc.
         */
        classStatus?: string;
      } = {},
    ) => {
      const id = lesson.id;
      const pending = timers.current.get(id);
      if (pending) {
        clearTimeout(pending);
        timers.current.delete(id);
      }
      setSavingLessons((prev) => new Set(prev).add(id));
      const done = () =>
        setSavingLessons((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      // Chờ request nháp đang bay để không đua với lần lưu chính thức.
      await inflight.current.get(id);
      if (remoteRef.current[id]) {
        done();
        if (!quiet) toast.warning(t("m03ConflictToast"));
        return false;
      }
      const draft = currentDraft(
        lesson,
        latest.current,
        dirtyRef.current.has(id),
      );
      const result = await apiRequest(`/api/m03/lessons/${id}/attendance`, {
        body: {
          expectedAttendanceVersion: lesson.attendanceVersion,
          expectedDraftVersion: draft.draftVersion,
          entries: buildSaveEntries(rows, lessonIndex, draft.entries),
          reason:
            classStatus && attendanceNeedsReason(classStatus)
              ? t("m03GridCompletedReason")
              : undefined,
        },
      });
      done();
      if (result.ok) {
        putKept(id, null);
        // Ô vừa chấm thêm trong lúc đang lưu: chưa nằm trong bản đã lưu.
        const now = latest.current[id];
        keepUnsaved(id, now ? changedIds(draft.entries, now.entries) : []);
        if (!silent && !quiet)
          toast.success(t("m03GridSavedToast", { code: lesson.code }));
        await refetch();
        return true;
      }
      if (result.code === "ATTENDANCE_DRAFT_STALE") {
        // Thiết bị khác vừa chấm thêm mà máy này chưa thấy: gộp rồi để giáo
        // viên xem lại, không lưu chính thức thứ họ chưa nhìn thấy.
        if (!latest.current[id]) putLocal(id, draft);
        const clean = adoptRemote(
          id,
          remoteDraft(result.details, draft.version),
        );
        if (!quiet)
          toast.warning(
            t(clean ? "m03GridSaveMergedFirst" : "m03ConflictToast"),
          );
        if (clean && dirtyRef.current.has(id)) {
          if (quiet) void persist(id, true);
          else schedule(id, 0);
        }
        return false;
      }
      if (result.code === "ATTENDANCE_STALE") {
        if (!latest.current[id]) putLocal(id, draft);
        // Giữ mọi lựa chọn giáo viên vừa định lưu; ô trùng bản đã lưu tự ẩn.
        keepUnsaved(id, [
          ...new Set([
            ...Object.keys(draft.entries),
            ...changedIds(draft.base, draft.entries),
          ]),
        ]);
        if (!quiet) toast.info(t("m03GridStale"));
        await refetch();
        return false;
      }
      // Lỗi mạng/máy chủ: GIỮ cờ "đang dở" (không để làm mới realtime ghi
      // đè các dấu chưa lưu) và gửi lại nháp — timer tự lưu vừa bị hủy ở
      // trên nên nếu không gửi lại, nháp chỉ còn trong bộ nhớ.
      if (!quiet) toast.error(errorText(result.code));
      if (dirtyRef.current.has(id)) void persist(id, quiet);
      return false;
    },
    [
      adoptRemote,
      currentDraft,
      errorText,
      keepUnsaved,
      persist,
      putKept,
      putLocal,
      refetch,
      schedule,
      t,
    ],
  );

  /** Gửi một lệnh sửa ô đã lưu; không tự tải lại, không báo thành công. */
  const sendCorrection = useCallback(
    (input: CorrectionInput, attendanceVersion: number) =>
      apiRequest<{ attendanceVersion: number }>(
        `/api/m03/attendance/${input.attendanceId}/correct`,
        {
          body: {
            status: input.status,
            lateMinutes: input.status === "LATE" ? input.lateMinutes : null,
            earlyLeaveMinutes: input.earlyLeaveMinutes,
            studentNote: input.studentNote?.trim() ? input.studentNote : null,
            reason: input.reason.trim(),
            historicalAdjustment: input.historicalAdjustment || undefined,
            expectedAttendanceVersion: attendanceVersion,
          },
        },
      ),
    [],
  );

  /**
   * Sửa một ô đã lưu. Trả về `"historical"` khi server đòi xác nhận sửa lịch
   * sử, `true` khi xong, `false` khi lỗi khác (đã báo lỗi).
   */
  const correct = useCallback(
    async (input: CorrectionInput): Promise<boolean | "historical"> => {
      const result = await sendCorrection(
        input,
        input.lesson.attendanceVersion,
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
    [errorText, refetch, sendCorrection, t],
  );

  /**
   * Các ô cần giáo viên chọn của một buổi (null = không có xung đột). `items`
   * rỗng: hai bản thực ra đã giống nhau, nơi dùng tự bỏ qua.
   */
  const conflictFor = useCallback(
    (
      lesson: GridLesson,
      rows: readonly GridRow[],
      lessonIndex: number,
    ): LessonConflict | null => {
      const theirs = remote[lesson.id];
      const draft = local[lesson.id];
      if (theirs && draft) {
        const { conflicts } = mergeMarks(
          draft.base,
          draft.entries,
          theirs.marks,
        );
        const items = conflictItems(
          rows,
          lessonIndex,
          Object.fromEntries(
            conflicts.map((id) => [id, draft.entries[id] ?? null]),
          ),
          theirs.marks,
        );
        return { kind: "draft", items };
      }
      const mine = kept[lesson.id];
      // Chưa tải xong bản vừa được lưu ở nơi khác thì chưa có gì để so.
      if (!mine || mine.version === lesson.attendanceVersion) return null;
      return {
        kind: "saved",
        items: conflictItems(rows, lessonIndex, mine.marks, draftFor(lesson)),
      };
    },
    [draftFor, kept, local, remote],
  );

  /**
   * Giáo viên đã chọn bản. `mine` với ô đã lưu chính thức là một lần sửa kết
   * quả (có lý do tự sinh, có lịch sử) như sửa trực tiếp trên bảng.
   */
  const resolveConflict = useCallback(
    async (
      lesson: GridLesson,
      conflict: LessonConflict,
      choice: "mine" | "server",
      historicalAdjustment = false,
    ) => {
      const id = lesson.id;
      if (conflict.kind === "draft") {
        const theirs = remoteRef.current[id];
        if (theirs) adoptRemote(id, theirs, choice);
        if (dirtyRef.current.has(id)) await persist(id);
        return;
      }
      if (choice === "server") {
        putKept(id, null);
        return;
      }
      let version = lesson.attendanceVersion;
      for (const { cell, mine, theirs } of conflict.items) {
        if (!cell.attendanceId || !cell.status) {
          setMark(lesson, mine.membershipId, mine);
          continue;
        }
        const sameStatus =
          mine.status === theirs.status &&
          mine.lateMinutes === theirs.lateMinutes;
        const result = await sendCorrection(
          {
            ...mine,
            attendanceId: cell.attendanceId,
            lesson,
            reason: sameStatus
              ? t("m03GridAutoReasonNote")
              : t("m03GridAutoReason", {
                  from: markLabel(theirs),
                  to: markLabel(mine),
                }),
            historicalAdjustment,
          },
          version,
        );
        if (!result.ok) {
          // Ô đã áp dụng sẽ trùng bản đã lưu và tự ẩn; ô còn lại vẫn được giữ.
          if (result.code === "ATTENDANCE_STALE") toast.info(t("m03GridStale"));
          else toast.error(errorText(result.code));
          await refetch();
          return;
        }
        version = result.data.attendanceVersion;
      }
      putKept(id, null);
      toast.success(t("m03ConflictApplied"));
      await refetch();
    },
    [
      adoptRemote,
      errorText,
      markLabel,
      persist,
      putKept,
      refetch,
      sendCorrection,
      setMark,
      t,
    ],
  );

  return {
    draftFor,
    setMark,
    saveLesson,
    flushLesson,
    correct,
    conflictFor,
    resolveConflict,
    /** Còn dấu nháp chưa gửi lên server: tạm dừng tự làm mới realtime. */
    hasUnsynced: dirty.size > 0,
    savingLessons,
  };
}
