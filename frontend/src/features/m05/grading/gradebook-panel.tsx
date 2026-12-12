"use client";

import type { FC } from "react";
import { M03Coming } from "@/features/m03/shared/coming";

/**
 * Chỗ cắm chế độ Bảng điểm (`?tab=bai-tap&xem=bang-diem`, thiết kế M05 12.4) —
 * `feat/m05-grading` thay ruột. Được gọi từ `ClassAssignmentsTab`.
 */
export const GradebookPanel: FC<{
  classId: string;
  readOnly: boolean;
}> = () => {
  return <M03Coming compact description="m05ComingGradebook" />;
};
