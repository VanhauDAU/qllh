"use client";

import { M03Coming, type ClassTabProps } from "../shared/coming";

/** Tab Điểm danh của lớp (giáo viên). Chỗ cắm — phần điểm danh (Codex) thay nội dung. */
export function ClassAttendanceTab({ classId, readOnly }: ClassTabProps) {
  void classId;
  void readOnly;
  return <M03Coming description="m03ComingAttendance" />;
}
