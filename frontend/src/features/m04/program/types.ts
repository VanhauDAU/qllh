import type { AssignmentKind } from "@qllh/domain";
import type { LessonPlanContent, SubmissionLabel } from "@qllh/domain/client";

export type LessonStatus = "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";

/** Tóm tắt giáo án ở danh sách buổi (null = chưa soạn). */
export type PlanSummary = {
  title: string;
  stepCount: number;
  minutes: number;
  updatedAt: string | null;
};

export type ProgramLesson = {
  id: string;
  code: string;
  title: string | null;
  kind: "REGULAR" | "MAKEUP" | "EXTRA";
  status: LessonStatus;
  startsAt: string;
  endsAt: string;
  timezone: string;
  documentCount: number;
  plan: PlanSummary | null;
};

/** `GET /api/m04/classes/[classId]/program`. */
export type Program = {
  class: {
    id: string;
    code: string;
    name: string;
    status: "DRAFT" | "ACTIVE" | "COMPLETED" | "ARCHIVED";
    timezone: string;
    writable: boolean;
  };
  syllabus: { overview: string; version: number; updatedAt: string | null };
  lessons: ProgramLesson[];
  templates: { count: number; max: number };
};

/** `GET /api/m04/lessons/[lessonId]/plan`. */
export type LessonPlanData = {
  lesson: {
    id: string;
    code: string;
    title: string | null;
    kind: ProgramLesson["kind"];
    status: LessonStatus;
    classId: string;
    className: string;
    classCode: string;
    startsAt: string;
    endsAt: string;
    timezone: string;
  };
  writable: boolean;
  plan: LessonPlanContent & { version: number; updatedAt: string | null };
};

export type PlanTemplate = LessonPlanContent & {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
  stepCount: number;
  minutes: number;
};

/** Học viên: giáo án không có ghi chú riêng (Q06). */
export type MemberPlan = Omit<LessonPlanContent, "teacherNote">;

/** `GET /api/m04/me/classes/[membershipId]/program`. */
export type MemberProgram = {
  class: { id: string; name: string };
  overview: string;
  lessons: Array<{
    id: string;
    code: string;
    title: string | null;
    startsAt: string;
    endsAt: string;
    timezone: string;
    status: "SCHEDULED" | "COMPLETED";
    plan: MemberPlan | null;
    /** Bài tập của buổi, chỉ bài học viên được giao (M05 Q03). */
    assignments: Array<{
      id: string;
      title: string;
      kind: AssignmentKind;
      dueAt: string | null;
      label: SubmissionLabel;
    }>;
  }>;
};
