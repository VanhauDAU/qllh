"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  ArrowLeft,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  Clock,
  Ban,
  EllipsisVertical,
  Lock,
  Search,
  StickyNote,
  Users,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { BlobAvatar } from "@/components/blob-avatar";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import {
  MARKS,
  MARK_STYLE,
  MinuteField,
  StatusSegment,
  type Mark,
} from "./status";
import {
  AttendanceConflictNotice,
  type ConflictRow,
} from "./attendance-conflicts";
import {
  changedIds,
  draftKey,
  keptKey,
  mergeMarks,
  parseMarks,
  remoteDraft,
  sameMark,
  type Entry,
  type KeptMarks,
  type LocalDraft,
  type Marks,
} from "./draft-merge";
import {
  clearDraftBackup,
  readDraftBackup,
  writeDraftBackup,
} from "@/lib/autosave/draft-backup";
import {
  AttendancePrivateNoteDialog,
  type PrivateNote,
} from "./attendance-private-note";

type Roster = {
  membershipId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  eligible: boolean;
  ineligibleReason: string | null;
  exceptionReason: string | null;
  absence: { status: string; needsReconfirm: boolean } | null;
  attendance: {
    id: string;
    status: Mark;
    lateMinutes: number | null;
    earlyLeaveMinutes: number | null;
    studentNote: string | null;
    recordedAt: string;
    firstRecordedAt: string;
    voidedAt: string | null;
    privateNote: PrivateNote;
  } | null;
  suggestedStatus: Mark;
};
type Payload = {
  lesson: {
    id: string;
    code: string;
    classId: string;
    startsAt: string;
    endsAt: string;
    timezone: string;
    attendanceVersion: number;
    classroom: { name: string; code: string };
  };
  roster: Roster[];
  draft: {
    payload: unknown;
    basedOnVersion: number;
    version: number;
    updatedAt: string;
  } | null;
};
const LIST_PATH = "/giaovien/diem-danh";
const studentPath = (studentId: string) =>
  `/giaovien/hoc-vien/${encodeURIComponent(studentId)}`;
/** Tên học viên trong danh sách điểm danh: link thật tới hồ sơ học viên. */
const STUDENT_LINK =
  "rounded-sm underline-offset-4 outline-none transition-colors hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring/50";
const defaults = (data: Payload) =>
  Object.fromEntries(
    data.roster.map((r) => [
      r.membershipId,
      {
        membershipId: r.membershipId,
        status: r.suggestedStatus,
        lateMinutes: r.attendance?.lateMinutes ?? null,
        earlyLeaveMinutes: r.attendance?.earlyLeaveMinutes ?? null,
        studentNote: r.attendance?.studentNote ?? null,
        exceptionReason: r.exceptionReason,
      },
    ]),
  ) as Marks;
/** Nháp server còn hiệu lực (dựa trên đúng phiên bản điểm danh hiện tại). */
const validDraft = (data: Payload): Marks =>
  data.draft?.basedOnVersion === data.lesson.attendanceVersion
    ? parseMarks(data.draft.payload)
    : {};
/** Chỉ những học viên khác mặc định/bản đã lưu — đúng nội dung của nháp. */
const changesOf = (data: Payload, entries: Marks): Marks => {
  const official = defaults(data);
  return Object.fromEntries(
    changedIds(official, entries).flatMap((id) =>
      entries[id] ? [[id, entries[id]]] : [],
    ),
  );
};
/** Ô hai nơi chấm khác nhau, chờ giáo viên chọn; `entries` đang giữ bản của mình. */
type Conflict = { kind: "draft" | "saved"; ids: string[]; theirs: Marks };
const MERGE_RETRIES = 3;
const meaningful = (entry: Entry) => ({
  membershipId: entry.membershipId,
  status: entry.status,
  lateMinutes: entry.status === "LATE" ? entry.lateMinutes : null,
  earlyLeaveMinutes: entry.earlyLeaveMinutes,
  studentNote: entry.studentNote?.trim() ? entry.studentNote : null,
  exceptionReason: entry.exceptionReason?.trim()
    ? entry.exceptionReason
    : undefined,
});
/**
 * Chế độ "Buổi" của tab Điểm danh trong trang lớp (ADR 0013): chi tiết một
 * buổi — phút muộn/về sớm, ghi chú riêng, ngoại lệ roster, hủy kết quả.
 * `backHref` quay về chế độ "Bảng" của cùng tab.
 */
export function LessonAttendanceScreen({
  lessonId,
  backHref = LIST_PATH,
  backLabel,
}: {
  lessonId: string;
  backHref?: string;
  backLabel?: string;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [data, setData] = useState<Payload | null>(null);
  const [entries, setEntries] = useState<Marks>({});
  /** Nội dung lúc mở/gộp gần nhất: khác đi thì hỏi trước khi rời trang. */
  const [base, setBase] = useState<Marks>({});
  const [error, setError] = useState<string | null>(null);
  const [draftTime, setDraftTime] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  /** Đích đang chờ xác nhận rời trang khi còn thay đổi chưa lưu. */
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [voidId, setVoidId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [privateFor, setPrivateFor] = useState<Roster | null>(null);
  const [query, setQuery] = useState("");
  const [notesOpen, setNotesOpen] = useState<Set<string>>(new Set());
  const listRef = useRef<HTMLOListElement>(null);
  /** Đã chọn rời trang trong hộp xác nhận: không hỏi lại bằng `beforeunload`. */
  const leaving = useRef(false);
  // Bản mới nhất cho các lệnh bất đồng bộ (tự lưu nháp, gộp xung đột).
  const latest = useRef({ data, entries, conflict });
  useEffect(() => {
    latest.current = { data, entries, conflict };
  });
  /** Nháp server mà máy này đã thấy: gốc để gộp và `expectedDraftVersion`. */
  const synced = useRef<{
    version: number;
    marks: Marks;
    /** Nháp trên server dựa trên bản điểm danh cũ: phải ghi lại. */
    outdated?: boolean;
  }>({ version: 0, marks: {} });
  /**
   * Gốc so sánh lúc phát sinh xung đột đang chờ chọn. Bản sao trên máy giữ gốc
   * này để tải lại trang vẫn hỏi, không biến thành "đã chọn bản của tôi".
   */
  const origin = useRef<Omit<LocalDraft, "entries"> | null>(null);
  /** Các lệnh lưu nháp chạy lần lượt, request cũ không tới sau request mới. */
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const commit = useCallback(
    (next: { data?: Payload; entries: Marks; conflict: Conflict | null }) => {
      latest.current = { ...latest.current, ...next };
      if (next.data) setData(next.data);
      setEntries(next.entries);
      setConflict(next.conflict);
    },
    [],
  );
  const load = useCallback(async () => {
    const r = await apiRequest<Payload>(
      `/api/m03/lessons/${lessonId}/attendance`,
    );
    if (!r.ok) {
      setError(errorText(r.code));
      return;
    }
    setError(null);
    const official = defaults(r.data);
    const marks = validDraft(r.data);
    synced.current = { version: r.data.draft?.version ?? 0, marks };
    // Nháp dựa trên bản điểm danh cũ: không tự áp lên kết quả mới hơn, đưa ô
    // khác nhau ra cho giáo viên chọn.
    const outdated =
      r.data.draft &&
      r.data.draft.basedOnVersion !== r.data.lesson.attendanceVersion
        ? parseMarks(r.data.draft.payload)
        : {};
    const ids = Object.keys(outdated).filter(
      (id) => official[id] && !sameMark(official[id], outdated[id]),
    );
    if (ids.length) synced.current.outdated = true;
    const server = { ...official, ...marks };
    let next = { ...server };
    ids.forEach((id) => {
      next[id] = outdated[id]!;
    });
    let found: Conflict | null = ids.length
      ? { kind: "saved", ids, theirs: official }
      : null;
    // Phần chấm chưa kịp lên server (mất mạng, tải lại trang, hoặc còn xung
    // đột chưa chọn). Chỉ lấy học viên có trong danh sách server vừa trả về.
    const version = r.data.lesson.attendanceVersion;
    const onRoster = (from: Marks) =>
      Object.fromEntries(Object.entries(from).filter(([id]) => official[id]));
    const local = readDraftBackup<LocalDraft>(draftKey(lessonId))?.value;
    const kept = readDraftBackup<KeptMarks>(keptKey(lessonId))?.value;
    const late: Marks = {};
    const keep = (id: string, entry: Entry | null | undefined) => {
      if (entry && official[id] && !sameMark(official[id], entry))
        late[id] = entry;
    };
    if (kept && kept.version < version)
      Object.entries(kept.marks).forEach(([id, entry]) => keep(id, entry));
    if (local && local.version !== version)
      changedIds(local.base, local.entries).forEach((id) =>
        keep(id, local.entries[id]),
      );
    origin.current = local
      ? {
          version: local.version,
          draftVersion: local.draftVersion,
          base: local.base,
        }
      : null;
    if (local && local.version === version) {
      const { merged, conflicts } = mergeMarks(
        { ...official, ...onRoster(local.base) },
        { ...official, ...onRoster(local.entries) },
        server,
      );
      next = merged;
      if (conflicts.length)
        found = { kind: "draft", ids: conflicts, theirs: server };
    }
    const lateIds = Object.keys(late);
    if (lateIds.length) {
      next = { ...next, ...late };
      found = {
        kind: "saved",
        ids: [...new Set([...(found?.ids ?? []), ...lateIds])],
        theirs: server,
      };
    }
    if (!found) origin.current = null;
    if (local && changedIds(server, next).length)
      toast.info(t("autosaveRestored"));
    commit({ data: r.data, entries: next, conflict: found });
    setBase(next);
    setDraftTime(r.data.draft?.updatedAt ?? null);
  }, [commit, lessonId, errorText, t]);
  useEffect(() => {
    void load();
  }, [load]);
  /**
   * Buổi vừa được lưu chính thức ở nơi khác: lấy bản mới, giữ mọi thay đổi
   * chưa lưu của giáo viên; ô hai bên khác nhau thì để giáo viên chọn.
   */
  const adoptSaved = useCallback(async () => {
    const r = await apiRequest<Payload>(
      `/api/m03/lessons/${lessonId}/attendance`,
    );
    const { data: previous, entries: mine } = latest.current;
    if (!r.ok || !previous) {
      if (!r.ok) toast.error(errorText(r.code));
      return;
    }
    const marks = validDraft(r.data);
    const theirs = { ...defaults(r.data), ...marks };
    // Nháp đã lên server thì người lưu chính thức đã thấy (server kiểm phiên
    // bản nháp): chỉ phần chấm thêm sau đó mới là "chưa lưu" của máy này.
    const { merged, conflicts } = mergeMarks(
      { ...defaults(previous), ...synced.current.marks },
      mine,
      theirs,
    );
    if (conflicts.length)
      origin.current ??= {
        version: previous.lesson.attendanceVersion,
        draftVersion: synced.current.version,
        base: synced.current.marks,
      };
    synced.current = { version: r.data.draft?.version ?? 0, marks };
    commit({
      data: r.data,
      entries: merged,
      conflict: conflicts.length
        ? { kind: "saved", ids: conflicts, theirs }
        : null,
    });
    setBase(theirs);
    toast.info(t("m03GridStale"));
  }, [commit, errorText, lessonId, t]);
  /** Thiết bị khác vừa lưu nháp: gộp theo từng học viên. False = cần chọn. */
  const adoptDraft = useCallback(
    (details: Record<string, unknown> | undefined) => {
      const { data: current, entries: mine } = latest.current;
      if (!current) return true;
      const official = defaults(current);
      const remote = remoteDraft(details, current.lesson.attendanceVersion);
      const theirs = { ...official, ...remote.marks };
      const { merged, conflicts } = mergeMarks(
        { ...official, ...synced.current.marks },
        mine,
        theirs,
      );
      if (conflicts.length)
        origin.current ??= {
          version: current.lesson.attendanceVersion,
          draftVersion: synced.current.version,
          base: synced.current.marks,
        };
      synced.current = remote;
      commit({
        entries: merged,
        conflict: conflicts.length
          ? { kind: "draft", ids: conflicts, theirs }
          : null,
      });
      return conflicts.length === 0;
    },
    [commit],
  );
  const sendDraft = useCallback(async () => {
    for (let attempt = 0; attempt <= MERGE_RETRIES; attempt += 1) {
      const { data: current, entries: mine, conflict } = latest.current;
      if (!current || conflict) return false;
      const marks = changesOf(current, mine);
      if (
        !synced.current.outdated &&
        !changedIds(synced.current.marks, marks).length
      )
        return true;
      const result = await apiRequest<{ version: number; updatedAt: string }>(
        `/api/m03/lessons/${lessonId}/attendance/draft`,
        {
          method: "PUT",
          body: {
            basedOnVersion: current.lesson.attendanceVersion,
            expectedDraftVersion: synced.current.version,
            entries: Object.values(marks).map(meaningful),
          },
        },
      );
      if (result.ok) {
        synced.current = { version: result.data.version, marks };
        setDraftTime(result.data.updatedAt);
        if (
          !changedIds(marks, changesOf(current, latest.current.entries)).length
        )
          clearDraftBackup(draftKey(lessonId));
        return true;
      }
      if (result.code === "ATTENDANCE_STALE") {
        await adoptSaved();
        return false;
      }
      if (result.code !== "ATTENDANCE_DRAFT_STALE") {
        toast.error(errorText(result.code));
        return false;
      }
      if (!adoptDraft(result.details)) {
        toast.warning(t("m03ConflictToast"));
        return false;
      }
      if (attempt === 0) toast.info(t("m03GridDraftMerged"));
    }
    return false;
  }, [adoptDraft, adoptSaved, errorText, lessonId, t]);
  /** Lưu nháp sau các lệnh đang chờ. True = nháp trên server đã đủ. */
  const pushDraft = useCallback(() => {
    queue.current = queue.current.then(sendDraft);
    return queue.current;
  }, [sendDraft]);
  // Chỉ vá ghi chú nội bộ trong dữ liệu đang xem — không đụng bảng đang chấm.
  const setPrivateNote = useCallback(
    (membershipId: string, note: PrivateNote) =>
      setData((prev) =>
        prev
          ? {
              ...prev,
              roster: prev.roster.map((row) =>
                row.membershipId === membershipId && row.attendance
                  ? {
                      ...row,
                      attendance: { ...row.attendance, privateNote: note },
                    }
                  : row,
              ),
            }
          : prev,
      ),
    [],
  );
  const dirty = changedIds(base, entries).length > 0;
  /** Có ô khác bản đã lưu chính thức (kể cả nháp khôi phục từ lần trước). */
  const unsaved = useMemo(
    () => !!data && changedIds(defaults(data), entries).length > 0,
    [data, entries],
  );
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (dirty && !leaving.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);
  const eligible = useMemo(
    () =>
      data?.roster.filter(
        (r) => r.eligible || entries[r.membershipId]?.exceptionReason,
      ) ?? [],
    [data, entries],
  );
  const counted = useMemo(
    () => data?.roster.filter((r) => r.eligible) ?? [],
    [data],
  );
  const others = useMemo(
    () => data?.roster.filter((r) => !r.eligible) ?? [],
    [data],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        MARKS.map((s) => [
          s,
          eligible.filter((r) => entries[r.membershipId]?.status === s).length,
        ]),
      ) as Record<Mark, number>,
    [eligible, entries],
  );
  const update = (id: string, patch: Partial<Entry>) =>
    setEntries((prev) => ({ ...prev, [id]: { ...prev[id]!, ...patch } }));
  const mark = (id: string, status: Mark) =>
    setEntries((prev) => {
      const e = prev[id]!;
      return {
        ...prev,
        [id]: {
          ...e,
          status,
          lateMinutes: status === "LATE" ? e.lateMinutes : null,
        },
      };
    });
  useEffect(() => {
    if (!data || conflict) return;
    if (
      !synced.current.outdated &&
      !changedIds(synced.current.marks, changesOf(data, entries)).length
    )
      return;
    const timer = window.setTimeout(() => void pushDraft(), 1800);
    return () => window.clearTimeout(timer);
  }, [conflict, data, entries, pushDraft]);
  // Bản sao trên máy cho tới khi nháp lên server.
  useEffect(() => {
    if (!data) return;
    const marks = changesOf(data, entries);
    if (!conflict && !changedIds(synced.current.marks, marks).length) {
      clearDraftBackup(draftKey(lessonId));
      return;
    }
    const from = origin.current ?? {
      version: data.lesson.attendanceVersion,
      draftVersion: synced.current.version,
      base: synced.current.marks,
    };
    writeDraftBackup<LocalDraft>(
      draftKey(lessonId),
      { ...from, entries: marks },
      from.version,
    );
  }, [conflict, data, entries, lessonId]);
  function resolveConflict(choice: "mine" | "server") {
    if (!conflict) return;
    origin.current = null;
    clearDraftBackup(keptKey(lessonId));
    const next = { ...entries };
    if (choice === "server")
      conflict.ids.forEach((id) => {
        const mark = conflict.theirs[id];
        if (mark) next[id] = mark;
      });
    commit({ entries: next, conflict: null });
  }
  async function save(historicalAdjustment = false) {
    if (!data) return;
    setSaving(true);
    // Chờ lệnh lưu nháp đang gửi để không đua với lần lưu chính thức.
    await queue.current;
    const current = latest.current;
    if (current.conflict || current.data !== data) {
      setSaving(false);
      setConfirmOpen(false);
      return;
    }
    const result = await apiRequest<{ attendanceVersion: number }>(
      `/api/m03/lessons/${lessonId}/attendance`,
      {
        body: {
          expectedAttendanceVersion: data.lesson.attendanceVersion,
          expectedDraftVersion: synced.current.version,
          entries: eligible.map((r) =>
            meaningful(current.entries[r.membershipId]!),
          ),
          reason: reason.trim() || undefined,
          historicalAdjustment,
        },
      },
    );
    setSaving(false);
    if (!result.ok) {
      if (result.code === "ATTENDANCE_STALE") {
        setConfirmOpen(false);
        await adoptSaved();
      } else if (result.code === "ATTENDANCE_DRAFT_STALE") {
        // Thiết bị khác vừa chấm thêm mà màn này chưa thấy: gộp, để giáo viên
        // xem lại rồi mới lưu chính thức.
        setConfirmOpen(false);
        toast.warning(
          t(
            adoptDraft(result.details)
              ? "m03GridSaveMergedFirst"
              : "m03ConflictToast",
          ),
        );
      } else toast.error(errorText(result.code));
      return;
    }
    setConfirmOpen(false);
    setReason("");
    toast.success(t("m03AttendanceSaved"));
    clearDraftBackup(draftKey(lessonId));
    clearDraftBackup(keptKey(lessonId));
    await load();
  }
  async function leaveWithDraft() {
    if (!data) return;
    if (!(await pushDraft())) {
      setLeaveTo(null);
      return;
    }
    setBase(entries);
    leaving.current = true;
    window.location.href = leaveTo ?? backHref;
  }
  /**
   * Bấm link rời trang (về danh sách, mở hồ sơ học viên) khi còn thay đổi
   * chưa lưu: hỏi trước. Mở tab mới (Ctrl/⌘/Shift/chuột giữa) giữ nguyên
   * trang này nên không cần hỏi.
   */
  function guardLeave(event: React.MouseEvent) {
    if (!dirty) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
      return;
    const href = (event.target as HTMLElement)
      .closest("a")
      ?.getAttribute("href");
    if (!href) return;
    event.preventDefault();
    setLeaveTo(href);
  }
  async function voidResult() {
    if (!voidId) return;
    const r = await apiRequest(`/api/m03/attendance/${voidId}/void`, {
      body: { reason: voidReason },
    });
    if (!r.ok) {
      toast.error(errorText(r.code));
      return;
    }
    setVoidId(null);
    setVoidReason("");
    toast.success(t("m03AttendanceSaved"));
    await load();
  }
  /** Phím 1–4 chấm trạng thái rồi sang dòng kế; ↑/↓ chuyển dòng. */
  function onRowKey(event: React.KeyboardEvent<HTMLLIElement>, id: string) {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, [role=menu]")) return;
    const rows = [
      ...(listRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []),
    ];
    const index = rows.indexOf(event.currentTarget);
    const digit = Number(event.key);
    if (digit >= 1 && digit <= MARKS.length) {
      event.preventDefault();
      mark(id, MARKS[digit - 1]!);
      (rows[index + 1] ?? rows[index])?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      rows[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
    }
  }

  if (error)
    return (
      <MascotNotice
        variant="error"
        title={t("m03AttendanceError")}
        description={error}
        action={
          <Button onClick={() => void load()}>{t("m03AttendanceRetry")}</Button>
        }
      />
    );
  if (!data) return <MascotLoader active layout="page" />;

  const { lesson } = data;
  const recorded = lesson.attendanceVersion > 0;
  const isOld = data.roster.some(
    (r) =>
      r.attendance &&
      !r.attendance.voidedAt &&
      Date.now() - new Date(r.attendance.firstRecordedAt).getTime() >
        7 * 86400000,
  );
  const lastSaved = data.roster
    .map((r) => r.attendance?.recordedAt)
    .filter((v): v is string => !!v)
    .sort()
    .at(-1);
  const total = eligible.length;
  const attended = counts.PRESENT + counts.LATE;
  const rate = total ? Math.round((attended * 100) / total) : null;
  const canSave = !saving && !conflict && total > 0 && (!recorded || unsaved);
  const needle = query.trim().toLowerCase();
  const visible = counted.filter(
    (r) =>
      !needle ||
      r.studentName.toLowerCase().includes(needle) ||
      r.studentCode.toLowerCase().includes(needle),
  );
  const zone = { timeZone: lesson.timezone };
  const statusLabel = t(MARK_STYLE.PRESENT.key);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div onClickCapture={guardLeave}>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {backLabel ?? t("m03AttendanceTitle")}
        </Link>
      </div>

      <header className="overflow-hidden rounded-2xl border bg-card shadow-xs">
        <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-md bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                {lesson.code}
              </span>
              <span className="text-muted-foreground">
                {lesson.classroom.code}
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                  recorded
                    ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                    : "bg-amber-500/12 text-amber-700 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full",
                    recorded ? "bg-emerald-500" : "bg-amber-500",
                  )}
                />
                {t(
                  recorded
                    ? "m03AttendanceFilterDone"
                    : "m03AttendanceFilterPending",
                )}
              </span>
            </div>
            <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">
              {lesson.classroom.name}
            </h1>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays aria-hidden className="size-4" />
                {format.dateTime(new Date(lesson.startsAt), {
                  weekday: "long",
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  ...zone,
                })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock aria-hidden className="size-4" />
                {format.dateTime(new Date(lesson.startsAt), {
                  timeStyle: "short",
                  ...zone,
                })}
                –
                {format.dateTime(new Date(lesson.endsAt), {
                  timeStyle: "short",
                  ...zone,
                })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users aria-hidden className="size-4" />
                {counted.length} {t("m03AttendanceStudents")}
              </span>
            </p>
          </div>
          <dl className="grid shrink-0 grid-cols-4 gap-1.5 sm:gap-2">
            {MARKS.map((s) => {
              const c = MARK_STYLE[s];
              return (
                <div
                  key={s}
                  className="min-w-16 rounded-xl border bg-background/60 px-2.5 py-2 text-center"
                >
                  <dd
                    className={cn("text-xl font-semibold tabular-nums", c.text)}
                  >
                    {counts[s]}
                  </dd>
                  <dt className="truncate text-[0.7rem] text-muted-foreground">
                    {t(c.short)}
                  </dt>
                </div>
              );
            })}
          </dl>
        </div>
        <div className="flex items-center gap-3 border-t bg-muted/30 px-4 py-2.5 sm:px-5">
          <div
            className="flex h-2 flex-1 overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={`${t("m03AttendanceRateShort")} ${rate ?? 0}%`}
          >
            {MARKS.map((s) =>
              counts[s] ? (
                <span
                  key={s}
                  className={cn("h-full", MARK_STYLE[s].solid)}
                  style={{ width: `${(counts[s] * 100) / (total || 1)}%` }}
                />
              ) : null,
            )}
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">
            {t("m03AttendanceRateShort")}{" "}
            <strong className="text-sm text-foreground tabular-nums">
              {rate === null ? "—" : `${rate}%`}
            </strong>
          </span>
        </div>
      </header>

      {conflict && (
        <AttendanceConflictNotice
          kind={conflict.kind}
          code={lesson.code}
          rows={conflict.ids.flatMap((id): ConflictRow[] => {
            const row = data.roster.find((r) => r.membershipId === id);
            const mine = entries[id];
            const theirs = conflict.theirs[id];
            return row && mine && theirs
              ? [
                  {
                    membershipId: id,
                    studentName: row.studentName,
                    mine,
                    theirs,
                  },
                ]
              : [];
          })}
          onResolve={resolveConflict}
        />
      )}

      <section className="overflow-hidden rounded-2xl border bg-card shadow-xs">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("m03AttendanceSearchStudent")}
              aria-label={t("m03AttendanceSearchStudent")}
              className="h-9 pl-8"
            />
          </div>
          <p className="hidden flex-1 text-xs text-muted-foreground xl:block">
            {t("m03AttendanceShortcutHint")}
          </p>
          <Button
            variant="outline"
            className="h-9"
            onClick={() =>
              setEntries((prev) =>
                Object.fromEntries(
                  Object.entries(prev).map(([id, e]) => [
                    id,
                    { ...e, status: "PRESENT" as Mark, lateMinutes: null },
                  ]),
                ),
              )
            }
          >
            <CheckCheck aria-hidden />
            {t("m03AttendanceAllPresent")}
          </Button>
        </div>
        {!visible.length ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {counted.length
              ? t("m03AttendanceNoResult")
              : t("m03AttendanceNoData")}
          </p>
        ) : (
          <ol ref={listRef} className="divide-y">
            {visible.map((r, index) => {
              const e = entries[r.membershipId];
              if (!e) return null;
              const c = MARK_STYLE[e.status];
              const noteOpen = notesOpen.has(r.membershipId) || !!e.studentNote;
              const saved = r.attendance && !r.attendance.voidedAt;
              return (
                <li
                  key={r.membershipId}
                  data-row
                  tabIndex={0}
                  onKeyDown={(event) => onRowKey(event, r.membershipId)}
                  className="px-3 py-2.5 outline-none transition-colors focus-visible:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-4"
                >
                  <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-4">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="hidden w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:block">
                        {index + 1}
                      </span>
                      <span
                        aria-hidden
                        className={cn(
                          "grid size-10 shrink-0 place-items-center rounded-full border-2 p-px transition-colors",
                          c.color,
                        )}
                      >
                        <BlobAvatar
                          seed={r.studentName}
                          className="size-full"
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          <Link
                            href={studentPath(r.studentId)}
                            onClick={guardLeave}
                            className={STUDENT_LINK}
                          >
                            {r.studentName}
                          </Link>
                        </p>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                          <span>{r.studentCode}</span>
                          {r.attendance?.privateNote ? (
                            <span className="inline-flex items-center gap-1">
                              ·
                              <Lock aria-hidden className="size-3" />
                              {t("m03AttendancePrivateNote")}
                            </span>
                          ) : null}
                          {r.absence?.status === "APPROVED" &&
                            !r.absence.needsReconfirm && (
                              <span className="text-sky-700 dark:text-sky-300">
                                · {t("m03AttendanceApprovedAbsence")}
                              </span>
                            )}
                          {r.absence?.status === "PENDING" && (
                            <span className="text-amber-700 dark:text-amber-300">
                              · {t("m03AttendancePendingAbsence")}
                            </span>
                          )}
                          {e.status === "LATE" && e.lateMinutes ? (
                            <span className={c.text}>
                              · {e.lateMinutes} {t("m03AttendanceMinutes")}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <StatusSegment
                        value={e.status}
                        onChange={(s) => mark(r.membershipId, s)}
                        label={`${r.studentName} · ${statusLabel}`}
                        className="flex-1 lg:w-[27rem] lg:flex-none"
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("m03AttendanceAddNote")}
                        aria-pressed={noteOpen}
                        title={t("m03AttendanceAddNote")}
                        className={cn(
                          "shrink-0",
                          e.studentNote && "text-primary",
                        )}
                        onClick={() =>
                          setNotesOpen((prev) => {
                            const next = new Set(prev);
                            if (next.has(r.membershipId))
                              next.delete(r.membershipId);
                            else next.add(r.membershipId);
                            return next;
                          })
                        }
                      >
                        <StickyNote aria-hidden />
                      </Button>
                      {saved ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            aria-label={t("m03AttendanceMore")}
                            render={
                              <Button
                                variant="ghost"
                                size="icon"
                                className="shrink-0"
                              />
                            }
                          >
                            <EllipsisVertical aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem onClick={() => setPrivateFor(r)}>
                              <Lock aria-hidden />
                              {t("m03AttendancePrivateNote")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => setVoidId(r.attendance!.id)}
                            >
                              <Ban aria-hidden />
                              {t("m03AttendanceVoid")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <span aria-hidden className="hidden size-8 lg:block" />
                      )}
                    </div>
                  </div>
                  {(e.status === "LATE" || noteOpen) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 lg:pl-[4.25rem]">
                      {e.status === "LATE" && (
                        <>
                          <MinuteField
                            label={t("m03AttendanceLateMinutes")}
                            unit={t("m03AttendanceMinutes")}
                            value={e.lateMinutes}
                            onChange={(v) =>
                              update(r.membershipId, { lateMinutes: v })
                            }
                          />
                          <MinuteField
                            label={t("m03AttendanceEarlyMinutes")}
                            unit={t("m03AttendanceMinutes")}
                            value={e.earlyLeaveMinutes}
                            onChange={(v) =>
                              update(r.membershipId, { earlyLeaveMinutes: v })
                            }
                          />
                        </>
                      )}
                      {noteOpen && (
                        <Input
                          aria-label={t("m03AttendanceNote")}
                          placeholder={t("m03AttendanceNote")}
                          value={e.studentNote ?? ""}
                          maxLength={1000}
                          className="h-8 min-w-48 flex-1"
                          onChange={(event) =>
                            update(r.membershipId, {
                              studentNote: event.target.value,
                            })
                          }
                        />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {others.length > 0 && (
          <details className="group border-t">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm text-muted-foreground hover:bg-muted/40">
              <ChevronDown
                aria-hidden
                className="size-4 transition-transform group-open:rotate-180"
              />
              {t("m03AttendanceNotCounted", { count: others.length })}
            </summary>
            <ul className="divide-y border-t bg-muted/20">
              {others.map((r) => {
                const e = entries[r.membershipId];
                const exception = e?.exceptionReason != null;
                return (
                  <li key={r.membershipId} className="space-y-2 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p className="text-sm font-medium">
                        <Link
                          href={studentPath(r.studentId)}
                          onClick={guardLeave}
                          className={STUDENT_LINK}
                        >
                          {r.studentName}
                        </Link>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.studentCode} ·{" "}
                        {t(
                          r.ineligibleReason === "PAUSED_AT_START"
                            ? "m03AttendancePaused"
                            : r.ineligibleReason === "JOINED_AFTER_START"
                              ? "m03AttendanceJoinedAfter"
                              : "m03AttendanceLeftBefore",
                        )}
                      </p>
                    </div>
                    {r.ineligibleReason === "JOINED_AFTER_START" && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={exception}
                          onChange={(event) =>
                            update(r.membershipId, {
                              exceptionReason: event.target.checked ? "" : null,
                            })
                          }
                        />
                        {t("m03AttendanceException")}
                      </label>
                    )}
                    {exception && e && (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Input
                          aria-label={t("m03AttendanceExceptionReason")}
                          placeholder={t("m03AttendanceExceptionReason")}
                          value={e.exceptionReason ?? ""}
                          className="h-9 sm:max-w-xs"
                          onChange={(event) =>
                            update(r.membershipId, {
                              exceptionReason: event.target.value,
                            })
                          }
                        />
                        <StatusSegment
                          value={e.status}
                          onChange={(s) => mark(r.membershipId, s)}
                          label={`${r.studentName} · ${statusLabel}`}
                          className="sm:w-[27rem]"
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>

      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-background/95 px-4 py-3 shadow-lg backdrop-blur supports-backdrop-filter:bg-background/80">
        <div className="min-w-0 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <span
              aria-hidden
              className={cn(
                "size-2 shrink-0 rounded-full",
                unsaved || !recorded ? "bg-amber-500" : "bg-emerald-500",
              )}
            />
            {unsaved
              ? t("m03AttendanceUnsavedChanges")
              : recorded
                ? t("m03AttendanceAllSaved")
                : t("m03AttendanceNotSavedYet")}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("m03AttendancePresentOf", { present: attended, total })}
            {draftTime && unsaved
              ? ` · ${t("m03AttendanceDraftSaved", {
                  time: format.dateTime(new Date(draftTime), {
                    timeStyle: "short",
                  }),
                })}`
              : recorded && lastSaved
                ? ` · ${format.dateTime(new Date(lastSaved), {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}`
                : ""}
          </p>
        </div>
        <Button
          size="lg"
          className="h-10 px-5"
          disabled={!canSave}
          onClick={() => (recorded ? setConfirmOpen(true) : void save())}
        >
          {saving
            ? t("m03AttendanceSaving")
            : recorded
              ? t("m03AttendanceUpdateSave")
              : t("m03AttendanceSave")}
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent
          closeLabel={t("m03AttendanceClose")}
          className="gap-4 p-5 sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle>
              {isOld
                ? t("m03AttendanceHistoricalAction")
                : t("m03AttendanceCorrectionTitle")}
            </DialogTitle>
            <DialogDescription>
              {isOld
                ? t("m03AttendanceHistorical")
                : t("m03AttendanceCorrectionHint")}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label={
              isOld
                ? t("m03AttendanceCorrectionReason")
                : t("m03AttendanceReasonOptional")
            }
            placeholder={
              isOld
                ? t("m03AttendanceCorrectionReason")
                : t("m03AttendanceReasonOptional")
            }
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <DialogFooter className="-mx-5 -mb-5 px-5">
            <DialogClose render={<Button variant="outline" />}>
              {t("m03AttendanceClose")}
            </DialogClose>
            <Button
              disabled={saving || (isOld && !reason.trim())}
              onClick={() => void save(isOld)}
            >
              {saving
                ? t("m03AttendanceSaving")
                : isOld
                  ? t("m03AttendanceHistoricalAction")
                  : t("m03AttendanceUpdateSave")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={leaveTo !== null}
        onOpenChange={(open) => {
          if (!open) setLeaveTo(null);
        }}
      >
        <DialogContent
          closeLabel={t("m03AttendanceClose")}
          className="gap-4 p-5 sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle>{t("m03AttendanceUnsavedChanges")}</DialogTitle>
            <DialogDescription>{t("m03AttendanceUnsaved")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="-mx-5 -mb-5 px-5">
            <Button
              variant="ghost"
              onClick={() => {
                setBase(entries);
                leaving.current = true;
                window.location.href = leaveTo ?? backHref;
              }}
            >
              {t("m03AttendanceLeave")}
            </Button>
            <Button variant="outline" onClick={() => void leaveWithDraft()}>
              {t("m03AttendanceSaveDraft")}
            </Button>
            <Button onClick={() => setLeaveTo(null)}>
              {t("m03AttendanceContinue")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {privateFor?.attendance ? (
        <AttendancePrivateNoteDialog
          attendanceId={privateFor.attendance.id}
          studentName={privateFor.studentName}
          note={privateFor.attendance.privateNote}
          onOpenChange={(open) => !open && setPrivateFor(null)}
          onSaved={(note) => setPrivateNote(privateFor.membershipId, note)}
          onStale={async () => {
            const r = await apiRequest<Payload>(
              `/api/m03/lessons/${lessonId}/attendance`,
            );
            if (!r.ok) return undefined;
            const note =
              r.data.roster.find(
                (row) => row.membershipId === privateFor.membershipId,
              )?.attendance?.privateNote ?? null;
            setPrivateNote(privateFor.membershipId, note);
            return note;
          }}
        />
      ) : null}

      <Dialog
        open={!!voidId}
        onOpenChange={(open) => {
          if (!open) setVoidId(null);
        }}
      >
        <DialogContent
          closeLabel={t("m03AttendanceClose")}
          className="gap-4 p-5 sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle>{t("m03AttendanceVoid")}</DialogTitle>
            <DialogDescription>{t("m03AttendanceVoidHint")}</DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label={t("m03AttendanceVoidReason")}
            placeholder={t("m03AttendanceVoidReason")}
            rows={3}
            maxLength={1000}
            value={voidReason}
            onChange={(event) => setVoidReason(event.target.value)}
          />
          <DialogFooter className="-mx-5 -mb-5 px-5">
            <DialogClose render={<Button variant="outline" />}>
              {t("m03AttendanceClose")}
            </DialogClose>
            <Button
              variant="destructive"
              disabled={!voidReason.trim()}
              onClick={() => void voidResult()}
            >
              {t("m03AttendanceVoid")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
