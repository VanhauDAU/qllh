"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import {
  outcomeOf,
  pendingItems,
  runBulkReturn,
  type BulkItem,
  type BulkOutcomes,
} from "./bulk-return";
import { GradeText, type Queue } from "./resources";

/**
 * Danh sách được chốt lúc mở hộp: bài chấm xong sau đó không tự vào lô, và kết
 * quả từng học viên ở lại trên màn hình cho tới khi giáo viên đóng.
 */
export function BulkReturnDialog({
  group,
  live,
  refresh,
  onClose,
}: {
  /** Bản chụp lúc giáo viên bấm "Trả hàng loạt". */
  group: Queue[number];
  /** Dữ liệu mới nhất của cùng bài tập, chỉ để báo có bài mới chấm xong. */
  live: Queue[number] | undefined;
  refresh: () => Promise<unknown>;
  onClose: () => void;
}) {
  const t = useTranslations(),
    error = useErrorText(),
    key = useIdempotencyKey();
  const ready = group.drafts.filter((d) => !d.reason),
    skipped = group.drafts.filter((d) => d.reason);
  const [outcomes, setOutcomes] = useState<BulkOutcomes>(new Map());
  const [started, setStarted] = useState(false),
    [running, setRunning] = useState(false);
  const pending = pendingItems(ready, outcomes);
  const returned = ready.filter(
    (d) => outcomeOf(outcomes, d.id).state === "returned",
  ).length;
  const known = new Set(group.drafts.map((d) => d.id));
  const fresh = (live?.drafts ?? []).filter(
    (d) => !d.reason && !known.has(d.id),
  ).length;

  async function submit() {
    setStarted(true);
    setRunning(true);
    const result = await runBulkReturn({
      items: ready,
      outcomes,
      onProgress: setOutcomes,
      send: (items) =>
        apiRequest("/api/m05/grades/return-bulk", {
          // Một khóa cho cả danh sách đã chốt; máy chủ tách theo từng bài nên
          // gửi lại phần còn thiếu không trả trùng.
          idempotencyKey: key.keyFor(ready.map((d) => [d.id, d.version])),
          body: {
            items: items.map((d) => ({
              gradeId: d.id,
              expectedVersion: d.version,
            })),
          },
        }),
    });
    setRunning(false);
    void refresh();
    const done = ready.every(
      (d) => outcomeOf(result.outcomes, d.id).state === "returned",
    );
    if (done) return { ok: true as const, data: null };
    // Mất phản hồi đã có dòng giải thích riêng; còn lại nêu đúng lý do.
    const explained =
      !result.stopped ||
      pendingItems(ready, result.outcomes).some(
        (d) => outcomeOf(result.outcomes, d.id).state === "unconfirmed",
      );
    return {
      ok: false as const,
      code: explained ? "HANDLED" : result.stopped!,
    };
  }

  const unresolved = ready.filter(
    (d) => outcomeOf(outcomes, d.id).state !== "returned",
  );
  const unconfirmed = unresolved.some(
    (d) => outcomeOf(outcomes, d.id).state === "unconfirmed",
  );
  const note = (d: BulkItem) => {
    const outcome = outcomeOf(outcomes, d.id);
    return outcome.state === "failed"
      ? error(outcome.reason)
      : t(
          outcome.state === "unconfirmed"
            ? "m05GradingBulkUnconfirmed"
            : "m05GradingBulkWaiting",
        );
  };
  return (
    <ActionDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      compactScroll
      reason={false}
      title={t("m05GradingBulk")}
      description={`${group.title} · ${group.className}`}
      cancelLabel={
        started || !ready.length ? t("modalClose") : t("actionCancel")
      }
      submitLabel={
        pending.length
          ? t(started ? "m05GradingBulkRetry" : "m05GradingBulkReturn", {
              count: pending.length,
            })
          : null
      }
      successText={t("m05GradingBulkResult", { count: ready.length })}
      onSubmit={submit}
    >
      {started && (
        <div role="status" className="grid gap-1 text-sm">
          {running ? (
            <p className="font-medium">
              {t("m05GradingBulkProgress", {
                done: ready.length - pending.length,
                total: ready.length,
              })}
            </p>
          ) : (
            // "Đã trả 0 bài" dễ hiểu nhầm là hỏng khi thật ra chưa rõ.
            (returned > 0 || !unconfirmed) && (
              <p className="font-medium">
                {t("m05GradingBulkResult", { count: returned })}
              </p>
            )
          )}
          {!running && unconfirmed && (
            <p className="text-muted-foreground">
              {t("m05GradingBulkRetryHint")}
            </p>
          )}
        </div>
      )}
      {!running && (
        <DraftRows
          items={started ? unresolved : ready}
          note={started ? note : undefined}
        />
      )}
      {!started && skipped.length > 0 && (
        <section className="grid gap-1">
          <h3 className="text-sm font-medium">
            {t("m05GradingBulkSkip", { count: skipped.length })}
          </h3>
          <DraftRows
            items={skipped}
            note={(d) => error(d.reason ?? undefined)}
          />
        </section>
      )}
      {!running && fresh > 0 && (
        <p className="text-sm text-muted-foreground">
          {t("m05GradingBulkFresh", { count: fresh })}
        </p>
      )}
    </ActionDialog>
  );
}

function DraftRows({
  items,
  note,
}: {
  items: readonly BulkItem[];
  note?: (item: BulkItem) => string;
}) {
  if (!items.length) return null;
  return (
    <ul className="divide-y border-y text-sm">
      {items.map((d) => (
        <li key={d.id} className="py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 font-medium wrap-anywhere">{d.name}</span>
            {(d.mode !== "NUMERIC" || d.score !== null) &&
              (d.mode !== "PASS_FAIL" || d.passed !== null) && (
                <span className="shrink-0 tabular-nums">
                  <GradeText grade={d} />
                </span>
              )}
          </div>
          {note && <p className="text-muted-foreground">{note(d)}</p>}
        </li>
      ))}
    </ul>
  );
}
