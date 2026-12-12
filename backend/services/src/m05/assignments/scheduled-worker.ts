import { systemTransaction } from "@qllh/database";
import {
  DomainError,
  PROGRAM_PUBLICATION_LIMITS,
  programRetryDelayMinutes,
} from "@qllh/domain";
import {
  dbNow,
  lockAssignment,
  m05SystemWorkspaceTransaction,
  workspaceIsActive,
} from "../shared/context";
import { withM05Errors } from "../shared/errors";
import type { Scope } from "./common";
import { publishIn } from "./publish";
import { pendingRelease, stopRelease } from "./release-store";

export const M05_QUEUES = {
  assignmentPublish: "m05-assignment-publish",
  reminders: "m05-reminders",
} as const;

const batchSize = 100;
type DueRelease = {
  id: string;
  workspaceId: string;
  assignmentId: string;
  publishAt: Date;
  attemptCount: number;
};

function duePage(requestId: string, cursor: DueRelease | undefined) {
  return systemTransaction(
    requestId,
    (tx) => tx.$queryRaw<DueRelease[]>`
    SELECT * FROM m05_due_releases(
      ${cursor?.publishAt ?? null}::timestamptz, ${cursor?.id ?? null}::text, ${batchSize}::integer
    )`,
  );
}

async function claim(scope: Scope, due: DueRelease) {
  const row = await lockAssignment(scope, due.assignmentId);
  if (
    row.status !== "DRAFT" ||
    !(await workspaceIsActive(scope.tx, due.workspaceId))
  )
    return null;
  const release = await pendingRelease(scope, due.assignmentId);
  const now = await dbNow(scope.tx);
  return release?.id === due.id &&
    release.attemptCount === due.attemptCount &&
    release.publishAt <= now &&
    release.nextAttemptAt <= now
    ? { row, release, now }
    : null;
}

function errorCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,60}$/.test(code)
    ? code
    : "UNKNOWN";
}

async function recordFailure(
  due: DueRelease,
  requestId: string,
  error: unknown,
) {
  if (error instanceof DomainError && error.code === "ASSIGNMENT_NOT_FOUND")
    return "skipped";
  return m05SystemWorkspaceTransaction(
    due.workspaceId,
    requestId,
    async (tx) => {
      const scope = { tx, workspaceId: due.workspaceId };
      const current = await claim(scope, due);
      if (!current) return "skipped";
      const { row, release, now } = current;
      let reasons: string[];
      if (error instanceof DomainError) {
        reasons = (error.details?.issues ?? [error.code]) as string[];
      } else {
        const attempt = release.attemptCount + 1;
        await tx.assignmentRelease.update({
          where: { id: release.id },
          data: {
            attemptCount: attempt,
            lastErrorCode: errorCode(error),
            nextAttemptAt: new Date(
              now.getTime() + programRetryDelayMinutes(attempt) * 60_000,
            ),
          },
        });
        if (attempt < PROGRAM_PUBLICATION_LIMITS.releaseAttemptsMax)
          return "retry";
        reasons = ["RETRY_EXHAUSTED"];
      }
      await stopRelease(
        scope,
        { ...release, classId: row.classId },
        { actorId: null, requestId },
        "FAILED",
        reasons,
        true,
      );
      return "failed";
    },
  );
}

type Outcome = "published" | "failed" | "skipped" | "retry";
type Hooks = {
  beforeCommit?: (scope: Scope, releaseId: string) => Promise<void>;
  onOutcome?: (event: {
    releaseId: string;
    outcome: Outcome;
    lagMs: number;
    errorCode?: string;
  }) => void;
};

/** Mỗi lịch có transaction riêng. Lỗi lúc ghi lần thử không làm nghẽn các bài khác. */
export async function runM05ScheduledPublish(
  requestId: string,
  hooks: Hooks = {},
) {
  const summary: Record<Outcome, number> = {
    published: 0,
    failed: 0,
    skipped: 0,
    retry: 0,
  };
  let cursor: DueRelease | undefined;
  for (;;) {
    const page = await duePage(requestId, cursor);
    for (const due of page) {
      let outcome: Outcome;
      let failureCode: string | undefined;
      try {
        outcome = await withM05Errors(() =>
          m05SystemWorkspaceTransaction(
            due.workspaceId,
            requestId,
            async (tx) => {
              const scope = { tx, workspaceId: due.workspaceId };
              const current = await claim(scope, due);
              if (!current) return "skipped";
              await publishIn(
                scope,
                { actorId: null, requestId },
                current.row,
                current.release,
              );
              await hooks.beforeCommit?.(scope, due.id);
              return "published";
            },
          ),
        );
      } catch (error) {
        failureCode = errorCode(error);
        outcome = await recordFailure(due, requestId, error).catch(
          (failure: unknown) =>
            errorCode(failure) === "ASSIGNMENT_NOT_FOUND" ? "skipped" : "retry",
        );
      }
      summary[outcome] += 1;
      hooks.onOutcome?.({
        releaseId: due.id,
        outcome,
        lagMs: Date.now() - due.publishAt.getTime(),
        errorCode: failureCode,
      });
    }
    if (page.length < batchSize) return summary;
    cursor = page.at(-1);
  }
}
