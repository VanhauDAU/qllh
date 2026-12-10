import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getStudentActor } from "@qllh/backend/m02";
import { getMemberClass } from "@qllh/services";
import { AdmissionBadge } from "@/features/m02/admissions/admission-badge";
import { PageHeader } from "@/features/portals/shared/page-header";
import { StudentClassTabs } from "./student-class-tabs";

/**
 * Khung chi tiết lớp của học viên (M03, phần nền): đầu trang + tab một mục
 * đích. Nội dung từng tab do phần tương ứng cắm vào (features/m03/README.md).
 */
export async function StudentClassScreen({
  membershipId,
}: {
  membershipId: string;
}) {
  const actor = await getStudentActor(await headers());
  const info = await getMemberClass(actor, membershipId);
  if (!info) notFound();
  return (
    <>
      <PageHeader
        title={info.className}
        description={`${info.workspaceName} · ${info.courseName} · ${info.classCode}`}
        actions={<AdmissionBadge kind="Membership" status={info.status} />}
      />
      <StudentClassTabs
        classId={info.classId}
        membershipId={info.membershipId}
      />
    </>
  );
}
