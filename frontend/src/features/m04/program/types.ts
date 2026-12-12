import type { AssignmentKind } from "@qllh/domain";
import type {
  LessonPlanContent,
  ProgramBlockReason,
  ProgramContentStatus,
  ProgramPolicyMode,
  ProgramPublicContent,
  ProgramReleaseMode,
  ProgramReleaseStatus,
  ProgramVisibility,
  SubmissionLabel,
} from "@qllh/domain/client";

export type LessonStatus = "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED";

/** Tóm tắt giáo án ở danh sách buổi (null = chưa soạn). */
export type PlanSummary = {
  title: string;
  stepCount: number;
  minutes: number;
  updatedAt: string | null;
};

/** Trạng thái công bố của một buổi (ADR 0015) — tách khỏi trạng thái lưu. */
export type PublicationSummary = {
  visibility: ProgramVisibility;
  version: number;
  publishedAt: string | null;
  revisionNo: number | null;
  hasUnpublishedChanges: boolean;
  pending: {
    mode: ProgramReleaseMode;
    offsetMinutes: number | null;
    dueAt: string | null;
    revisionNo: number;
    frozenAt: string;
    differsFromDraft: boolean;
  } | null;
  issue: {
    status: ProgramReleaseStatus;
    reasonCode: string | null;
    at: string;
  } | null;
};

/** Cài đặt công bố mặc định của lớp: chỉ chọn sẵn trong hộp công bố. */
export type ProgramPolicy = {
  defaultMode: ProgramPolicyMode;
  defaultOffsetMinutes: number | null;
  version: number;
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
  /** Lúc công bố LỊCH của buổi (khác công bố nội dung). */
  publishedAt: string | null;
  version: number;
  planVersion: number;
  plan: PlanSummary | null;
  /** Có ít nhất một trường dành cho học viên. */
  hasPublicText: boolean;
  publication: PublicationSummary;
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
    publishable: boolean;
  };
  policy: ProgramPolicy;
  syllabus: {
    hasDraft: boolean;
    updatedAt: string | null;
    visibility: ProgramVisibility;
    publishedAt: string | null;
    hasUnpublishedChanges: boolean;
  };
  lessons: ProgramLesson[];
  templates: { count: number; max: number };
};

/** `GET /api/m04/classes/[classId]/syllabus`. */
export type ClassSyllabusData = {
  overview: string;
  version: number;
  updatedAt: string | null;
  writable: boolean;
  publishable: boolean;
  classVersion: number;
  publication: {
    visibility: ProgramVisibility;
    version: number;
    publishedAt: string | null;
    revisionNo: number | null;
    currentOverview: string | null;
    hasUnpublishedChanges: boolean;
  };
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
    publishedAt: string | null;
    version: number;
  };
  writable: boolean;
  publishBlock: ProgramBlockReason | null;
  publication: PublicationSummary & {
    currentContent: ProgramPublicContent | null;
    pendingContent: ProgramPublicContent | null;
  };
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

/** Phần chung của một buổi ở cổng học viên (không có chữ của bản soạn). */
export type MemberLesson = {
  id: string;
  code: string;
  title: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  status: "SCHEDULED" | "COMPLETED";
  contentStatus: ProgramContentStatus;
  /** Chỉ có khi chưa mở và giáo viên đã hẹn mốc. */
  releaseAt?: string;
};

/** `GET /api/m04/me/classes/[membershipId]/program`. */
export type MemberProgram = {
  class: { id: string; name: string };
  overview:
    | { visibility: "LOCKED" }
    | { visibility: "VISIBLE"; content: string; publishedAt: string };
  lessons: Array<
    MemberLesson & {
      publishedTitle?: string;
      /** Bài tập của buổi, chỉ bài học viên được giao (M05 Q03). */
      assignments: Array<{
        id: string;
        title: string;
        kind: AssignmentKind;
        dueAt: string | null;
        label: SubmissionLabel;
      }>;
    }
  >;
};

/** `GET /api/m04/me/classes/[membershipId]/program/lessons/[lessonId]`. */
export type MemberProgramLesson = MemberLesson & {
  publishedAt?: string;
  content?: ProgramPublicContent;
};
