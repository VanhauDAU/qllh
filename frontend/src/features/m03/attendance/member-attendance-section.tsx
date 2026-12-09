import { M03Coming, type MemberSectionProps } from "../shared/coming";

/** Mục Chuyên cần của học viên. Chỗ cắm — phần điểm danh (Codex). */
export function MemberAttendanceSection({
  classId,
  membershipId,
}: MemberSectionProps) {
  void classId;
  void membershipId;
  return <M03Coming description="m03ComingStudentAttendance" />;
}

/** Mục Báo vắng của học viên. Chỗ cắm — phần điểm danh (Codex). */
export function MemberAbsencesSection({
  classId,
  membershipId,
}: MemberSectionProps) {
  void classId;
  void membershipId;
  return <M03Coming description="m03ComingStudentAbsences" />;
}
