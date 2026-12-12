import type {
  StudentAssignment,
  StudentAssignmentPage,
} from "../../../../../backend/services/src/m05/submissions/read";
import type { readTargetSubmission } from "../../../../../backend/services/src/m05/submissions/teacher";
import { apiRequest, type ApiResult } from "@/lib/api-client";

export type {
  StudentAssignment,
  StudentAssignmentCard,
} from "../../../../../backend/services/src/m05/submissions/read";
export type StudentAttempt = StudentAssignment["attempts"][number];
export type TargetSubmission = Awaited<ReturnType<typeof readTargetSubmission>>;
export type SubmitReceipt = {
  attemptId: string;
  submittedAt: string;
  late: boolean;
};

const assignments = "/api/m05/me/assignments";
const assignment = (id: string) => `${assignments}/${encodeURIComponent(id)}`;
export const targetSubmissionPath = (id: string) =>
  `/api/m05/targets/${encodeURIComponent(id)}`;

export async function loadAssignments(membershipId?: string) {
  const items: StudentAssignmentPage["items"] = [];
  const search = new URLSearchParams();
  if (membershipId) search.set("membershipId", membershipId);
  let result: ApiResult<StudentAssignmentPage>;
  do {
    result = await apiRequest<StudentAssignmentPage>(
      `${assignments}?${search}`,
    );
    if (!result.ok) return result;
    items.push(...result.data.items);
    if (!result.data.nextCursor) break;
    if (result.data.nextCursor === search.get("cursor")) break;
    search.set("cursor", result.data.nextCursor);
  } while (result.ok && result.data.nextCursor);
  return { ok: true, data: { ...result.data, items } } as const;
}

export function loadAssignment(id: string) {
  return apiRequest<StudentAssignment>(assignment(id));
}

export function writeDraft<T>(id: string, body: unknown) {
  return apiRequest<T>(`${assignment(id)}/draft`, { method: "PUT", body });
}

export function submitAssignment(id: string, body: unknown, key: string) {
  return apiRequest<SubmitReceipt>(`${assignment(id)}/submit`, {
    method: "POST",
    body,
    idempotencyKey: key,
  });
}

export function cancelDraftUpload(assetId: string) {
  return apiRequest(`/api/m05/me/uploads/${encodeURIComponent(assetId)}`, {
    method: "DELETE",
  });
}
