"use client";

import { MemberDocumentsList } from "./member-documents";

/** Tab Tài liệu trong lớp của học viên (thiết kế 12.4). */
export function StudentDocumentsTab({
  membershipId,
}: {
  membershipId: string;
}) {
  return (
    <MemberDocumentsList membershipId={membershipId} showClassFilter={false} />
  );
}
