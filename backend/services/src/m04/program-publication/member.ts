/**
 * Học viên đọc chương trình (thiết kế 8.2, F09). CHỈ qua các hàm `member_*` —
 * chúng không đọc bản soạn. Danh sách chỉ có lịch và trạng thái mở; chữ của một
 * buổi chỉ tải khi học viên mở buổi đó.
 */
import {
  DomainError,
  effectiveDue,
  programContentStatus,
  submissionLabel,
  type ProgramContentStatus,
  type ProgramReleaseMode,
} from "@qllh/domain";
import { z } from "zod";
import type { M01Actor } from "../../m01/shared";
import {
  memberAssignments,
  memberDeadlineState,
} from "../../m05/shared/member-access";
import { dbNow, studentReadTransaction } from "../shared";
import type { Tx } from "./store";

const idSchema = z.string().min(1).max(40);

type MemberLessonRow = {
  lessonId: string;
  code: string;
  lessonTitle: string | null;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  status: "SCHEDULED" | "COMPLETED";
  open: boolean;
  publishedAt: Date | null;
  pendingMode: ProgramReleaseMode | null;
  pendingDueAt: Date | null;
};

async function syllabusFor(tx: Tx, membershipId: string) {
  const [row] = await tx.$queryRaw<
    Array<{
      classId: string;
      className: string;
      overview: string;
      updatedAt: Date | null;
    }>
  >`SELECT * FROM member_class_syllabus(${membershipId})`;
  // Không có quyền đọc (không phải membership của mình, đã rời lớp…).
  if (!row) throw new DomainError("MEMBERSHIP_NOT_FOUND", undefined, 404);
  return row;
}

function lessonDto(row: MemberLessonRow, now: Date) {
  const contentStatus: ProgramContentStatus = programContentStatus(
    row.open,
    row.pendingMode ? { mode: row.pendingMode, dueAt: row.pendingDueAt } : null,
    now,
  );
  return {
    id: row.lessonId,
    code: row.code,
    title: row.lessonTitle,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    timezone: row.timezone,
    status: row.status,
    contentStatus,
    ...(contentStatus === "SCHEDULED" || contentStatus === "WAITING_PROCESSING"
      ? { releaseAt: row.pendingDueAt }
      : {}),
  };
}

/**
 * Bài tập buổi (M05 Q03): hàm SQL chỉ trả bài học viên này được giao. Độc lập
 * với việc nội dung buổi đã mở hay chưa.
 */
async function lessonAssignments(tx: Tx, membershipId: string, now: Date) {
  return (await memberAssignments(tx, membershipId)).map((row) => {
    const state = memberDeadlineState(row, 0);
    return {
      id: row.assignmentId,
      lessonId: row.lessonId,
      title: row.title,
      kind: row.kind,
      dueAt: effectiveDue(state.target, state.assignment, state.openResubmit),
      label: submissionLabel(
        { ...state, late: row.late, returned: row.currentReturned },
        now,
      ),
    };
  });
}

/** Lộ trình của lớp mình học: tổng quan đã công bố + lịch và trạng thái mở. */
export async function getMyProgram(actor: M01Actor, membershipId: string) {
  const id = idSchema.parse(membershipId);
  return studentReadTransaction(actor, async (tx) => {
    const syllabus = await syllabusFor(tx, id);
    const now = await dbNow(tx);
    const rows = await tx.$queryRaw<
      Array<MemberLessonRow & { publishedTitle: string | null }>
    >`SELECT * FROM member_program(${id})`;
    const assignments = await lessonAssignments(tx, id, now);
    const byLesson = new Map<
      string,
      Omit<(typeof assignments)[number], "lessonId">[]
    >();
    for (const { lessonId, ...item } of assignments) {
      if (lessonId === null) continue;
      const group = byLesson.get(lessonId);
      if (group) group.push(item);
      else byLesson.set(lessonId, [item]);
    }
    return {
      class: { id: syllabus.classId, name: syllabus.className },
      overview: syllabus.updatedAt
        ? {
            visibility: "VISIBLE" as const,
            content: syllabus.overview,
            publishedAt: syllabus.updatedAt,
          }
        : { visibility: "LOCKED" as const },
      lessons: rows.map((row) => ({
        ...lessonDto(row, now),
        ...(row.open && row.publishedTitle
          ? { publishedTitle: row.publishedTitle }
          : {}),
        assignments: byLesson.get(row.lessonId) ?? [],
      })),
    };
  });
}

/** Một buổi: có chữ khi và chỉ khi `contentStatus` là OPEN. */
export async function getMyProgramLesson(
  actor: M01Actor,
  membershipId: string,
  lessonId: string,
) {
  const membership = idSchema.parse(membershipId);
  const lesson = idSchema.parse(lessonId);
  return studentReadTransaction(actor, async (tx) => {
    await syllabusFor(tx, membership);
    const now = await dbNow(tx);
    const [row] = await tx.$queryRaw<
      Array<
        MemberLessonRow & {
          title: string | null;
          objectives: string | null;
          content: string | null;
          preparation: string | null;
          studentNotes: string | null;
        }
      >
    >`SELECT * FROM member_program_lesson(${membership}, ${lesson})`;
    if (!row) throw new DomainError("LESSON_NOT_FOUND", undefined, 404);
    return {
      ...lessonDto(row, now),
      ...(row.open
        ? {
            publishedAt: row.publishedAt,
            content: {
              title: row.title ?? "",
              objectives: row.objectives ?? "",
              content: row.content ?? "",
              preparation: row.preparation ?? "",
              studentNotes: row.studentNotes ?? "",
            },
          }
        : {}),
    };
  });
}
