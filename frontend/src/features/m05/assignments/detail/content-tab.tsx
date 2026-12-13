"use client";

import { useState } from "react";
import { quizPublic, type Quiz } from "@qllh/domain";
import { teacherVersionSrc } from "@/features/m04/library/library-parts";
import { formatQuizKey, QuizPlayer } from "../../quiz/quiz-player";
import { useQuizLabels } from "../../quiz/labels";
import { QuestionExplanation } from "../../quiz/question-explanation";
import { ReviewNote } from "../../quiz/quiz-review";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { History, PencilLine } from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { formatDateTime } from "@/lib/format";
import type { AssignmentFileView, AssignmentRevisionView } from "../types";
import { assignmentEditorHref } from "../../shared/links";
import { AssignmentContentView } from "../content-view";
import { assignmentApi, type AssignmentDetailView } from "../types";

/** Tab Đề bài: đề học viên đang thấy và các bản đề trước đó. */
export function ContentTab({ detail }: { detail: AssignmentDetailView }) {
  const t = useTranslations();
  const locale = useLocale();
  const [viewing, setViewing] = useState<
    AssignmentDetailView["revisions"][number] | null
  >(null);
  const editable = detail.writable && detail.stage === "OPEN";
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <DataPanel
        title={t("m05AssignmentsCurrentContent")}
        actions={
          editable ? (
            <Link
              href={assignmentEditorHref(detail.id)}
              className={buttonVariants({
                variant: "outline",
                className: "min-h-11",
              })}
            >
              <PencilLine aria-hidden />
              {detail.hasPendingRevision
                ? t("m05AssignmentsContinueRevision")
                : t("m05AssignmentsEditContent")}
            </Link>
          ) : undefined
        }
      >
        <AssignmentContentView
          body={detail.content.body}
          files={detail.content.files}
          links={detail.content.links}
          className="p-4 sm:p-5"
        />
        {detail.content.quiz && (
          <TeacherQuiz
            quiz={detail.content.quiz}
            files={detail.content.files}
          />
        )}
      </DataPanel>
      <DataPanel title={t("m05AssignmentsHistory")}>
        <ol className="divide-y">
          {detail.revisions.map((revision) => (
            <li key={revision.id} className="grid gap-1 px-4 py-3 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {t("m05AssignmentsVersion", { number: revision.number })}
                {revision.isCurrent ? (
                  <Badge variant="secondary">{t("m05AssignmentsInUse")}</Badge>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground">
                {[
                  t(`m05AssignmentsChange_${revision.changeKind}`),
                  formatDateTime(
                    revision.publishedAt,
                    locale,
                    detail.class.timezone,
                  ),
                  revision.publishedBy,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {revision.changeNote ? (
                <p className="break-words">{revision.changeNote}</p>
              ) : null}
              {revision.submissions ? (
                <p className="text-xs text-muted-foreground">
                  {t("m05AssignmentsVersionSubmissions", {
                    count: revision.submissions,
                  })}
                </p>
              ) : null}
              {revision.isCurrent ? null : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-2 min-h-9 justify-self-start"
                  onClick={() => setViewing(revision)}
                >
                  <History aria-hidden />
                  {t("m05AssignmentsViewVersion")}
                </Button>
              )}
            </li>
          ))}
        </ol>
      </DataPanel>
      {viewing ? (
        <Dialog open onOpenChange={() => setViewing(null)}>
          <DialogContent
            closeLabel={t("modalClose")}
            className="max-h-[90dvh] gap-4 overflow-y-auto p-5 sm:max-w-2xl"
          >
            <DialogHeader>
              <DialogTitle>{viewing.title}</DialogTitle>
              <DialogDescription>
                {t("m05AssignmentsVersion", { number: viewing.number })}
              </DialogDescription>
            </DialogHeader>
            <OldRevision assignmentId={detail.id} revisionId={viewing.id} />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function OldRevision({
  assignmentId,
  revisionId,
}: {
  assignmentId: string;
  revisionId: string;
}) {
  const errorText = useErrorText();
  const query = useApiQuery<AssignmentRevisionView>(
    assignmentApi(assignmentId, `/revisions/${encodeURIComponent(revisionId)}`),
  );
  if (query.error) return <p>{errorText(query.error.code)}</p>;
  if (!query.data) return <Skeleton className="h-40" />;
  const { body, files, links, quiz } = query.data;
  return (
    <>
      <AssignmentContentView body={body} files={files} links={links} />
      {quiz && <TeacherQuiz quiz={quiz} files={files} />}
    </>
  );
}

function TeacherQuiz({
  quiz,
  files,
}: {
  quiz: Quiz;
  files: AssignmentFileView[];
}) {
  const t = useQuizLabels();
  const [showKey, setShowKey] = useState(true);
  return (
    <div className="grid min-w-0 gap-3 p-4">
      <label className="flex min-h-9 items-center gap-2 justify-self-end text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={showKey}
          onChange={(event) => setShowKey(event.target.checked)}
        />
        {t.showSolutions}
      </label>
      <QuizPlayer
        quiz={quizPublic(quiz)}
        answers={{}}
        resolveMedia={(id) =>
          files.some(
            (file) => file.versionId === id && file.fileState === "READY",
          )
            ? teacherVersionSrc(id)
            : undefined
        }
        questionFooter={
          showKey
            ? (publicQuestion) => {
                const q = quiz.questions.find(
                  ({ id }) => id === publicQuestion.id,
                );
                if (!q) return null;
                return (
                  <ReviewNote
                    solution={formatQuizKey(q, q.key, t) || t.manualSolution}
                    explanation={
                      q.explanation && (
                        <QuestionExplanation
                          question={q}
                          answerKey={q.key}
                          explanation={q.explanation}
                        />
                      )
                    }
                  />
                );
              }
            : undefined
        }
      />
    </div>
  );
}
