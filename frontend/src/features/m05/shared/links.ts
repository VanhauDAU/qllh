import { programHref } from "@/features/m04/program/links";

/**
 * Đường dẫn M05 — nguồn duy nhất cho hai nhánh chức năng. Giữ khớp `href` của
 * thông báo ở backend `services/src/m02/admissions/notifications.ts`.
 */
const id = encodeURIComponent;

export const ASSIGNMENTS_PATH = "/giaovien/bai-tap";
export const GRADING_PATH = "/giaovien/cham-bai";
export const MEMBER_ASSIGNMENTS_PATH = "/hocvien/bai-tap";
export const MEMBER_RESULTS_PATH = "/hocvien/ket-qua";

export type AssignmentTab = "tong-quan" | "bai-nop" | "de-bai" | "cai-dat";

export const assignmentHref = (assignmentId: string, tab?: AssignmentTab) =>
  `${ASSIGNMENTS_PATH}/${id(assignmentId)}${tab ? `?tab=${tab}` : ""}`;

export const assignmentEditorHref = (assignmentId: string) =>
  `${ASSIGNMENTS_PATH}/${id(assignmentId)}/soan`;

/** Màn chấm của một lần nộp. */
export const gradingHref = (attemptId: string) =>
  `${GRADING_PATH}/${id(attemptId)}`;

export const classAssignmentsHref = (classId: string) =>
  `/giaovien/lop-hoc/${id(classId)}?tab=bai-tap`;

/** Mục Bài tập của một buổi, nằm trong tab Chương trình của lớp. */
export const LESSON_ASSIGNMENTS_ANCHOR = "bai-tap-buoi";
export const lessonAssignmentsHref = (classId: string, lessonId: string) =>
  `${programHref(classId, lessonId)}#${LESSON_ASSIGNMENTS_ANCHOR}`;

export const gradebookHref = (classId: string) =>
  `${classAssignmentsHref(classId)}&xem=bang-diem`;

export const memberAssignmentHref = (assignmentId: string) =>
  `${MEMBER_ASSIGNMENTS_PATH}/${id(assignmentId)}`;

export const memberResultsHref = (membershipId?: string) =>
  membershipId
    ? `/hocvien/lop-hoc/${id(membershipId)}?tab=ket-qua`
    : MEMBER_RESULTS_PATH;

/** Tệp học viên mở qua bài tập (đề, bài nộp của mình, tệp chữa). */
export const memberFileHref = (
  membershipId: string,
  assetId: string,
  download = false,
) =>
  `/api/m05/me/files/${id(assetId)}?membershipId=${id(membershipId)}${download ? "&download=1" : ""}`;

/** Màn chấm bài và Bảng điểm do `feat/m05-grading` mở; bật khi nhánh đó xong. */
export const GRADING_ENABLED = false as boolean;

/** Trang bài tập của học viên do `feat/m05-submissions` mở; bật khi nhánh đó xong. */
export const MEMBER_ASSIGNMENTS_ENABLED = false as boolean;
