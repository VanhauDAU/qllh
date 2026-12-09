import type { MascotState } from "./types";

/**
 * Trạng thái Pinky theo vòng đời thực thể (lớp, khóa học, đơn…). Một chỗ để mọi
 * trang chi tiết hiển thị cùng một "tâm trạng" cho cùng một trạng thái.
 */
const STATUS_STATES: Record<string, MascotState> = {
  DRAFT: "thinking",
  PENDING: "thinking",
  ACTIVE: "idle",
  OPEN: "idle",
  COMPLETED: "celebrate",
  ARCHIVED: "sleeping",
  CLOSED: "sleeping",
  CANCELLED: "empty",
};

export function mascotStateForStatus(
  status: string | null | undefined,
): MascotState {
  return (status && STATUS_STATES[status]) || "idle";
}
