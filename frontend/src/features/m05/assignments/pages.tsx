import { notFound, redirect } from "next/navigation";
import { DomainError } from "@qllh/domain";
import { assignmentTodos, getAssignment } from "@qllh/services";
import { serializable } from "@/features/m04/library/types";
import { getViewer } from "@/features/portals/shared/viewer";
import { assignmentEditorHref } from "../shared/links";
import { AssignmentsScreen } from "./assignments-screen";
import { AssignmentDetailScreen } from "./detail/detail-screen";

export async function AssignmentsPage() {
  const { actor } = await getViewer();
  return (
    <AssignmentsScreen todos={serializable(await assignmentTodos(actor))} />
  );
}

/** Bài chưa giao chỉ có một nơi để làm việc là trình soạn. */
export async function AssignmentDetailPage({
  assignmentId,
}: {
  assignmentId: string;
}) {
  const { actor } = await getViewer();
  const detail = await getAssignment(actor, assignmentId).catch(
    (error: unknown) => {
      if (error instanceof DomainError && error.status === 404) return null;
      throw error;
    },
  );
  if (!detail) notFound();
  if (detail.stage === "DRAFT" || detail.stage === "SCHEDULED")
    redirect(assignmentEditorHref(detail.id));
  return <AssignmentDetailScreen detail={serializable(detail)} />;
}
