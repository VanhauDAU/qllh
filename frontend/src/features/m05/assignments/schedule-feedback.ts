export function scheduleFailure(reasons: readonly string[]) {
  if (reasons.includes("POLICY_MIGRATION_RECONFIRM"))
    return {
      message: "m05AssignmentsFailureMigration",
      action: "m05AssignmentsSchedule",
      section: null,
    } as const;
  if (reasons.some((reason) => reason.startsWith("LINKED_LESSON_")))
    return {
      message: "m05AssignmentsFailureLesson",
      action: "m05AssignmentsFailureChangeLesson",
      section: "lesson",
    } as const;
  if (reasons.some((reason) => reason.startsWith("DUE_")))
    return {
      message: "m05AssignmentsFailureDue",
      action: "m05AssignmentsFailureChangeDue",
      section: "due",
    } as const;
  if (reasons.some((reason) => reason.startsWith("FILE_")))
    return {
      message: "m05AssignmentsFailureFile",
      action: "m05AssignmentsFailureChangeFile",
      section: "files",
    } as const;
  if (reasons.includes("NO_STUDENTS"))
    return {
      message: "m05AssignmentsFailureAudience",
      action: "m05AssignmentsSomeStudents",
      section: "audience",
    } as const;
  if (
    reasons.includes("CLASS_NOT_ACTIVE") ||
    reasons.includes("CLASS_COMPLETED")
  )
    return {
      message: "m05AssignmentsFailureClass",
      action: "m05AssignmentsDetail",
      section: null,
    } as const;
  return {
    message: "m05AssignmentsFailureRetry",
    action: "m05AssignmentsSchedule",
    section: null,
  } as const;
}
