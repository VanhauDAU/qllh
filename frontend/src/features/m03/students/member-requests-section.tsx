import { M03Coming, type MemberSectionProps } from "../shared/coming";

/** Mục Yêu cầu (tạm nghỉ/quay lại/thôi học) của học viên. Chỗ cắm — phần học viên (Codex). */
export function MemberRequestsSection({
  classId,
  membershipId,
}: MemberSectionProps) {
  void classId;
  void membershipId;
  return <M03Coming description="m03ComingStudentRequests" />;
}
