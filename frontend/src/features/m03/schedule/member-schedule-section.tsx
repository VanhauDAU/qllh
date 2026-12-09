import { M03Coming, type MemberSectionProps } from "../shared/coming";

/** Mục Lịch học trong chi tiết lớp của học viên. Chỗ cắm — phần lịch học (Claude). */
export function MemberScheduleSection({
  classId,
  membershipId,
}: MemberSectionProps) {
  void classId;
  void membershipId;
  return <M03Coming description="m03ComingStudentSchedule" />;
}
