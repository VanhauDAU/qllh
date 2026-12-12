"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";
import { Award, ChevronRight, MessageCircle } from "lucide-react";
import { Textarea } from "@qllh/ui/components/textarea";
import { Button } from "@qllh/ui/components/button";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest } from "@/lib/api-client";
import { memberAssignmentHref } from "../shared/links";
import { SubmissionFileLink } from "../submissions/submission-files";
import { useAssignmentClock } from "../submissions/use-assignment-resource";
import { Resource, GradeText, type Results } from "./resources";

export function MemberResultsSection({
  membershipId,
}: {
  classId: string;
  membershipId: string;
}) {
  return <ResultList membershipId={membershipId} />;
}
export function ResultsPage() {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t("navResults")} />
      <ResultList />
    </>
  );
}
function ResultList({ membershipId }: { membershipId?: string }) {
  const t = useTranslations();
  return (
    <Resource<Results>
      url={
        "/api/m05/me/results" +
        (membershipId ? "?membershipId=" + membershipId : "")
      }
    >
      {(data) => {
        const official = data.results.filter((r) => r.isOfficial);
        const memberships = new Map(
          [...data.finals, ...official].map((r) => [
            r.membershipId,
            r.className,
          ]),
        );
        return memberships.size ? (
          <div className="grid gap-4">
            {Array.from(memberships, ([id, name]) => (
              <DataPanel key={id} title={name || t("m05GradingFinal")}>
                <ul className="divide-y">
                  {official
                    .filter((r) => r.membershipId === id)
                    .map((r) => (
                      <li key={r.gradeId}>
                        <Link
                          className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted/50"
                          href={
                            memberAssignmentHref(r.assignmentId) + "#ket-qua"
                          }
                        >
                          <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                            {r.title}
                          </span>
                          <strong className="text-primary">
                            <GradeText grade={r} />
                          </strong>
                          <ChevronRight className="size-4" />
                        </Link>
                      </li>
                    ))}
                </ul>
                {data.finals
                  .filter((f) => f.membershipId === id)
                  .slice(0, 1)
                  .map((f) => (
                    <div key={f.number} className="grid gap-2 bg-primary/5 p-4">
                      <h3 className="flex items-center gap-2 font-semibold">
                        <Award className="size-4" />
                        {t("m05GradingFinal")}
                      </h3>
                      <FinalText row={f} />
                    </div>
                  ))}
              </DataPanel>
            ))}
          </div>
        ) : (
          <EmptyState mascot="empty" title={t("m05GradingEmptyResults")} />
        );
      }}
    </Resource>
  );
}
export function FinalText({
  row,
}: {
  row: {
    score: string | null;
    maxScore: string | null;
    passed: boolean | null;
    comment: string;
  };
}) {
  const t = useTranslations();
  return (
    <>
      <div className="flex gap-3 font-semibold text-primary">
        {row.score !== null && (
          <span>
            {row.score}/{row.maxScore}
          </span>
        )}
        {row.passed !== null && (
          <span>{t(row.passed ? "m05GradingPASSED" : "m05GradingFAILED")}</span>
        )}
      </div>
      <p className="whitespace-pre-wrap wrap-anywhere">{row.comment}</p>
    </>
  );
}
export function AssignmentResults({
  assignmentId,
  membershipId,
}: {
  assignmentId: string;
  membershipId: string;
}) {
  const t = useTranslations();
  return (
    <section id="ket-qua" className="scroll-mt-20">
      <Resource<Results>
        url={`/api/m05/me/results?assignmentId=${assignmentId}&membershipId=${membershipId}`}
      >
        {(data, refresh) => {
          const official = data.results.find((r) => r.isOfficial);
          if (!official) return null;
          const history = data.results.filter(
            (r) => r.gradeId !== official.gradeId,
          );
          return (
            <DataPanel title={t("m05GradingResult")}>
              <div className="grid gap-4 p-4 sm:p-5">
                <ResultCard
                  row={official}
                  dbTime={data.now}
                  refresh={refresh}
                />
                {history.length > 0 && (
                  <details className="border-t">
                    <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
                      {t("m05GradingHistory")} · {history.length}
                    </summary>
                    <ul className="divide-y">
                      {history.map((r) => (
                        <li key={r.gradeId} className="py-3">
                          <p className="mb-2 text-xs text-muted-foreground">
                            {t("m05GradingHistoryItem", {
                              attempt: r.attemptNumber,
                              number: r.number,
                            })}
                          </p>
                          <ResultCard
                            row={r}
                            dbTime={data.now}
                            refresh={refresh}
                          />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </DataPanel>
          );
        }}
      </Resource>
    </section>
  );
}
function ResultCard({
  row,
  dbTime,
  refresh,
}: {
  row: Results["results"][number];
  dbTime: string;
  refresh: () => Promise<unknown>;
}) {
  const t = useTranslations(),
    locale = useLocale(),
    now = useAssignmentClock(dbTime);
  const [dialog, setDialog] = useState<"open" | "withdraw" | null>(null);
  const pending = row.disputes.find((d) => d.status === "PENDING");
  const inWindow =
    row.reviewUntil && Date.parse(row.reviewUntil) >= now.getTime();
  const date = (s: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(s));
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
          <Award />
        </span>
        <div>
          <p className="text-3xl font-semibold tracking-tight text-primary">
            <GradeText grade={row} />
          </p>
          <time
            className="text-xs text-muted-foreground"
            dateTime={row.returnedAt}
          >
            {date(row.returnedAt)}
          </time>
        </div>
      </div>
      <p className="whitespace-pre-wrap wrap-anywhere">{row.feedback}</p>
      {row.changeReason && (
        <p className="text-sm wrap-anywhere">
          {t("m05GradingReason")} · {row.changeReason}
        </p>
      )}
      {row.files.map((f) => (
        <SubmissionFileLink
          key={f.assetId}
          membershipId={row.membershipId}
          assetId={f.assetId}
          name={f.name ?? f.extension}
          group={f.formatGroup}
          bytes={f.bytes}
        />
      ))}
      {row.disputes.map((d) => (
        <div className="rounded-lg bg-muted/60 p-3 text-sm" key={d.id}>
          <b>{t(`m05GradingStatus_${d.status}`)}</b>
          <p className="whitespace-pre-wrap wrap-anywhere">{d.body}</p>
          {d.response && (
            <p className="mt-2 whitespace-pre-wrap wrap-anywhere">
              {d.response}
            </p>
          )}
        </div>
      ))}
      {(pending || inWindow) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setDialog(pending ? "withdraw" : "open")}
          >
            <MessageCircle />
            {t(pending ? "m05GradingWithdraw" : "m05GradingReview")}
          </Button>
          {inWindow && (
            <span className="text-xs text-muted-foreground">
              {t("m05GradingUntil", { time: date(row.reviewUntil!) })}
            </span>
          )}
        </div>
      )}
      <ActionDialog
        open={dialog !== null}
        onOpenChange={(v) => {
          if (!v) setDialog(null);
        }}
        reason={false}
        title={t(
          dialog === "withdraw" ? "m05GradingWithdraw" : "m05GradingReview",
        )}
        submitLabel={t(
          dialog === "withdraw" ? "m05GradingWithdraw" : "m05GradingReview",
        )}
        description={row.title}
        onSubmit={async (form) => {
          const withdraw = dialog === "withdraw";
          const r = await apiRequest(
            withdraw
              ? `/api/m05/me/disputes/${pending!.id}`
              : `/api/m05/me/grades/${row.gradeId}/disputes`,
            {
              method: withdraw ? "DELETE" : "POST",
              body: {
                membershipId: row.membershipId,
                assignmentId: row.assignmentId,
                body: String(form.get("reason") ?? ""),
              },
            },
          );
          if (r.ok) await refresh();
          return r;
        }}
      >
        {dialog === "open" && (
          <label className="grid gap-2 text-sm font-medium">
            {t("m05GradingReview")}
            <Textarea name="reason" required maxLength={2000} rows={4} />
          </label>
        )}
      </ActionDialog>
    </div>
  );
}
