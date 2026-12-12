import type { SubmitBlockReason, SubmitDecision } from "@qllh/domain/client";
import type { SaveStatus } from "@/lib/autosave/use-versioned-autosave";

export type AssignmentGroup = "todo" | "submitted" | "returned";

export function assignmentGroup(label: string): AssignmentGroup {
  if (label === "RETURNED") return "returned";
  if (label === "SUBMITTED" || label === "SUBMITTED_LATE") return "submitted";
  return "todo";
}

export function deadlineLabel(dueAt: string | null, now: Date) {
  if (!dueAt) return { kind: "none" } as const;
  const minutes = Math.ceil((Date.parse(dueAt) - now.getTime()) / 60_000);
  if (minutes <= 0 || minutes > 24 * 60) return { kind: "absolute" } as const;
  return minutes < 60
    ? ({ kind: "relative", quantity: minutes, unit: "minute" } as const)
    : ({
        kind: "relative",
        quantity: Math.ceil(minutes / 60),
        unit: "hour",
      } as const);
}

export function isCheckingFile(status: string) {
  return ["PENDING", "UPLOADED", "SCANNING"].includes(status);
}

/**
 * Trạng thái bản nháp nói đúng thực tế (Audit 06, EXT-03): chỉ báo "Đã lưu" khi
 * máy chủ đã nhận, không nhầm xung đột hay phần đang chờ với đã lưu.
 */
export function draftSaveText({
  status,
  reachable,
  unprotected,
}: {
  status: SaveStatus | null;
  reachable: boolean;
  unprotected: boolean;
}) {
  if (unprotected) return "autosaveNotKept";
  if (status === "conflict") return "autosaveConflictStatus";
  if (!reachable) return "m05SubmissionsOffline";
  if (status === "error") return "m05SubmissionsSaveError";
  if (status === "saving") return "formSaving";
  if (status === "pending") return "m04ProgramEditing";
  return "m05SubmissionsSaved";
}

export function submitBlock({
  decision,
  uploading,
  files,
  hasContent,
  saveStatus,
}: {
  decision: SubmitDecision;
  uploading: boolean;
  files: readonly { status: string }[];
  hasContent: boolean;
  saveStatus: string | null;
}):
  | { kind: "policy"; reason: SubmitBlockReason }
  | { kind: "upload"; count: number }
  | { kind: "files" | "empty" | "save" | "conflict" }
  | null {
  if (!decision.allowed) return { kind: "policy", reason: decision.reason };
  const checking = files.filter((file) => isCheckingFile(file.status)).length;
  if (uploading || checking)
    return { kind: "upload", count: Math.max(checking, 1) };
  if (files.some((file) => file.status !== "READY")) return { kind: "files" };
  if (saveStatus === "conflict") return { kind: "conflict" };
  if (saveStatus === "error") return { kind: "save" };
  if (!hasContent) return { kind: "empty" };
  return null;
}
