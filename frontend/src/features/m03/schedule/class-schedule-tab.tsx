"use client";

import { M03Coming, type ClassTabProps } from "../shared/coming";

/** Tab Lịch học của lớp (giáo viên). Chỗ cắm — phần lịch học (Claude) thay nội dung. */
export function ClassScheduleTab({ classId, readOnly }: ClassTabProps) {
  void classId;
  void readOnly;
  return <M03Coming description="m03ComingSchedule" compact />;
}
