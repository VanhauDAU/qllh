import {
  contentIssues,
  publishIssues,
  type AssignmentIssue,
} from "@qllh/domain/client";
import type { AssignmentEditorView, AssignmentFileView } from "../types";

/** Phần được tự lưu. Thông tin tệp (tên, dung lượng) giữ riêng ngoài bản nháp. */
export type DraftValue = AssignmentEditorView["content"] &
  AssignmentEditorView["settings"] & {
    attachments: Array<{ versionId: string; caption: string }>;
  };

export const toDraftValue = (editor: AssignmentEditorView): DraftValue => ({
  ...editor.content,
  ...editor.settings,
  attachments: editor.files.map(({ versionId, caption }) => ({
    versionId,
    caption,
  })),
});

/** Bài đã công bố chỉ gửi phần đề; đối tượng, hạn… có lệnh riêng. */
export function toPayload(value: DraftValue, revising: boolean) {
  const { title, body, links, attachments, gradeMode, maxScore } = value;
  return revising
    ? { title, body, links, attachments, gradeMode, maxScore }
    : value;
}

/** Những gì còn thiếu, tính bằng đúng quy tắc của máy chủ. */
export function draftIssues(
  editor: AssignmentEditorView,
  value: DraftValue,
  files: AssignmentFileView[],
  now: Date,
  publishAt: string | null = null,
): AssignmentIssue[] {
  const facts = {
    title: value.title,
    body: value.body,
    links: value.links,
    files: files.map((file) => ({ state: file.fileState, bytes: file.bytes })),
    grade: { mode: value.gradeMode, maxScore: value.maxScore },
  };
  if (editor.revising) return contentIssues(facts, editor.limits);
  const active = new Set(
    editor.members
      .filter((member) => member.status === "ACTIVE")
      .map((member) => member.membershipId),
  );
  return publishIssues(
    {
      ...facts,
      classStatus: editor.class.status,
      scope: value.scope,
      activeStudents: value.membershipIds.filter((id) => active.has(id)).length,
      allowedForms: value.allowedForms,
      dueAt: value.dueAt,
      publishAt,
    },
    editor.limits,
    now,
  );
}
