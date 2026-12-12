import type { Prisma } from "@qllh/database";
import type { SyncKind } from "../../m04/shared";

export type AssignmentSignal = Extract<
  SyncKind,
  "assignments_changed" | "grading_changed"
>;

/**
 * Báo các màn đang mở rằng một bài vừa đổi (thiết kế 12.8). Hàm SQL tự chọn
 * người nhận: giáo viên và học viên còn được giao bài đó; học viên phát thì chỉ
 * giáo viên và chính mình. KHÔNG dùng `signalClassChanged` cho bài tập: tín
 * hiệu đó gửi cả lớp và để lộ việc có bài riêng. Chạy được trong mọi ngữ cảnh
 * (giáo viên, MEMBER, worker, nhận lời mời).
 *
 * `teacherOnly`: nháp đề, nháp chấm, ghi chú riêng.
 */
export async function signalAssignment(
  tx: Prisma.TransactionClient,
  assignmentId: string,
  kind: AssignmentSignal,
  options: { teacherOnly?: boolean } = {},
) {
  await tx.$queryRaw`SELECT m05_signal_assignment(
    ${assignmentId}, ${kind}, ${options.teacherOnly === true})`;
}
