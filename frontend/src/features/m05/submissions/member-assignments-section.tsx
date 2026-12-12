"use client";

import type { FC } from "react";
import { M03Coming } from "@/features/m03/shared/coming";

/**
 * Chỗ cắm tab Bài tập trong lớp của học viên (thiết kế M05 12.5) —
 * `feat/m05-submissions` thay ruột, dùng chung danh sách với menu Bài tập.
 */
export const MemberAssignmentsSection: FC<{
  classId: string;
  membershipId: string;
}> = () => {
  return <M03Coming description="m05ComingMemberAssignments" />;
};
