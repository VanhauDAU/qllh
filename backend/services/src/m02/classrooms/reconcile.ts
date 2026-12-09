import { m02ContextTransaction } from "@qllh/database";

/** Đối chiếu bộ đếm quota của một workspace, không ghi lại số liệu. */
export async function reconcileClassroomUsage(workspaceId: string): Promise<{
  courseCount: { stored: number; actual: number };
  classCount: { stored: number; actual: number };
}> {
  if (!workspaceId) throw new Error("workspaceId is required");
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId, requestId: "m02.classrooms.reconcile" },
    async (tx) => {
      const usage = await tx.workspaceUsage.findUniqueOrThrow({
        where: { workspaceId },
        select: { courseCount: true, classCount: true },
      });
      const [courseCount, classCount] = await Promise.all([
        tx.course.count({ where: { workspaceId, status: "ACTIVE" } }),
        tx.classroom.count({
          where: { workspaceId, status: { in: ["DRAFT", "ACTIVE"] } },
        }),
      ]);
      return {
        courseCount: { stored: usage.courseCount, actual: courseCount },
        classCount: { stored: usage.classCount, actual: classCount },
      };
    },
  );
}
