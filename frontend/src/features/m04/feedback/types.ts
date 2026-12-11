import type { FeedbackRating, FeedbackState } from "@qllh/domain/client";

/** Nội dung một nhận xét (nháp hoặc bản đã gửi). */
export type FeedbackContent = {
  rating: FeedbackRating | null;
  tags: string[];
  customTags: string[];
  message: string;
};

export type SentFeedback = FeedbackContent & {
  sentAt: string;
  sendCount: number;
};

export type RecentFeedback = {
  lessonId: string;
  lessonCode: string;
  startsAt: string;
  rating: FeedbackRating | null;
  tags: string[];
  customTags: string[];
  message: string;
  sentAt: string | null;
};

export type BoardStudent = {
  membershipId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  reachable: boolean;
  eligible: boolean;
  feedback: FeedbackContent & {
    id: string | null;
    version: number;
    state: FeedbackState;
    sent: SentFeedback | null;
  };
  recent: RecentFeedback[];
};

export type LessonPlanBrief = {
  title: string;
  objectives: string;
  steps: Array<{ title: string; minutes: number }>;
  minutes: number;
  content: string;
};

/** `GET /api/m04/lessons/[lessonId]/feedback`. */
export type FeedbackBoard = {
  lesson: {
    id: string;
    code: string;
    title: string | null;
    /** Tóm tắt giáo án (Q07: đọc từ LessonPlan); null = chưa soạn. */
    plan: LessonPlanBrief | null;
    classId: string;
    className: string;
    startsAt: string;
    endsAt: string;
    timezone: string;
    status: string;
    attendanceVersion: number;
    open: boolean;
  };
  students: BoardStudent[];
  stats: {
    eligible: number;
    rated: number;
    sent: number;
    sendable: number;
    distribution: Record<FeedbackRating, number>;
  };
  emailEnabled: boolean;
};

/** `GET /api/m04/classes/[classId]/feedback`. */
export type ClassFeedbackSummary = {
  lessons: Array<{
    lessonId: string;
    rated: number;
    sent: number;
    sendable: number;
  }>;
};

/** `GET /api/m04/me/feedback?membershipId=`. */
export type MemberFeedback = {
  items: Array<{
    lessonId: string;
    lessonCode: string;
    lessonTitle: string | null;
    startsAt: string;
    rating: FeedbackRating;
    tags: string[];
    customTags: string[];
    message: string;
    sentAt: string;
    sendCount: number;
  }>;
};

/** `GET /api/m04/feedback/inbox`. */
export type FeedbackInbox = {
  now: string;
  items: Array<{
    lessonId: string;
    lessonCode: string;
    lessonTitle: string | null;
    startsAt: string;
    endsAt: string;
    timezone: string;
    classId: string;
    className: string;
    classCode: string;
    missing: number;
  }>;
};
