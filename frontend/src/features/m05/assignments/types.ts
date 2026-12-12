import type {
  AssignmentDetail,
  AssignmentEditor,
  AssignmentRow,
  AssignmentTargetRow,
  getAssignmentRevision,
} from "@qllh/services";
import type { AssignmentStage } from "@qllh/domain/client";
import type { Jsonify } from "@/features/m04/library/types";

export type AssignmentRowView = Jsonify<AssignmentRow>;
export type AssignmentDetailView = Jsonify<AssignmentDetail>;
export type AssignmentEditorView = Jsonify<AssignmentEditor>;
export type AssignmentTargetView = Jsonify<AssignmentTargetRow>;
export type AssignmentRevisionView = Jsonify<
  Awaited<ReturnType<typeof getAssignmentRevision>>
>;
export type AssignmentFileView = AssignmentEditorView["files"][number];
export type MemberView = AssignmentEditorView["members"][number];

export type AssignmentListView = {
  items: AssignmentRowView[];
  total: number;
  stages: Record<AssignmentStage, number>;
  nextCursor: string | null;
  now: string;
};

export const ASSIGNMENTS_API = "/api/m05/assignments";
export const assignmentApi = (id: string, path = "") =>
  `${ASSIGNMENTS_API}/${encodeURIComponent(id)}${path}`;
