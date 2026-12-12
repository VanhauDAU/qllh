"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Download, ChevronRight, Award } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { assignmentHref, gradingHref } from "../shared/links";
import {
  GradeText,
  Resource,
  selectStyle,
  fieldStyle,
  type Book,
} from "./resources";
import { FinalDialog } from "./final-dialog";
type Member = Book[number]["targets"][number]["student"];
export function Cell({
  assignment,
  memberId,
}: {
  assignment: Book[number];
  memberId: string;
}) {
  const t = useTranslations(),
    target = assignment.targets.find(
      (r) => r.student.membershipId === memberId,
    );
  return (
    <Link
      className="inline-flex min-h-11 max-w-full items-center rounded px-2 text-sm font-medium wrap-anywhere hover:bg-accent focus-visible:ring-2"
      href={
        target?.attemptId
          ? gradingHref(target.attemptId)
          : assignmentHref(assignment.id, "bai-nop")
      }
    >
      {target?.grade ? (
        <span className="font-semibold tabular-nums text-primary">
          <GradeText grade={target.grade} />
        </span>
      ) : (
        t(`m05SubmissionState_${target?.label ?? "NOT_ASSIGNED"}`)
      )}
    </Link>
  );
}
export function GradebookPanel({
  classId,
  readOnly,
}: {
  classId: string;
  readOnly: boolean;
}) {
  const url = `/api/m05/classes/${classId}/gradebook`;
  return (
    <Resource<Book> key={classId} url={url}>
      {(book) => (
        <Matrix
          book={book}
          url={url}
          readOnly={book.length ? !book[0]!.canGrade : readOnly}
        />
      )}
    </Resource>
  );
}
function Matrix({
  book,
  url,
  readOnly,
}: {
  book: Book;
  url: string;
  readOnly: boolean;
}) {
  const t = useTranslations();
  const [statsId, setStatsId] = useState("");
  const [selected, setSelected] = useState(""),
    [status, setStatus] = useState(""),
    [editing, setEditing] = useState<Member | null>(null),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const all = Array.from(
    new Map(
      book.flatMap((a) =>
        a.targets.map((r) => [r.student.membershipId, r.student] as const),
      ),
    ).values(),
  ).sort((a, b) => a.name.localeCompare(b.name));
  const members = all.filter((m) => !status || m.status === status);
  const mobile = members.find((m) => m.membershipId === selected) ?? members[0];
  const dates = new URLSearchParams();
  if (from) dates.set("from", from);
  if (to) dates.set("to", to);
  if (!all.length)
    return <EmptyState title={t("m05GradingEmptyBook")} mascot="empty" />;
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <select
          className={selectStyle}
          aria-label={t("m05AssignmentsStageFilter")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t("m05AssignmentsStageAll")}</option>
          {Array.from(new Set(all.map((m) => m.status)), (s) => (
            <option key={s} value={s}>
              {t(`m03StudentsStatus_${s}`)}
            </option>
          ))}
        </select>
        <details
          className="min-w-0 max-w-full"
          onToggle={(e) => {
            if (e.currentTarget.open && !statsId) setStatsId(book[0]?.id ?? "");
          }}
        >
          <summary className="flex min-h-11 cursor-pointer items-center rounded-lg border px-3 text-sm font-medium">
            {t("m05GradingStats")}
          </summary>
          {statsId && (
            <div className="my-2 grid min-w-0 gap-3">
              <select
                className={selectStyle}
                aria-label={t("navAssignments")}
                value={statsId}
                onChange={(e) => setStatsId(e.target.value)}
              >
                {book.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
              <Resource<Record<string, number>>
                key={statsId}
                url={`/api/m05/assignments/${statsId}/stats`}
              >
                {(stats) => (
                  <dl className="grid grid-cols-2 gap-2">
                    {Object.entries(stats).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex justify-between gap-2 rounded bg-muted/60 px-2 py-1 text-sm"
                      >
                        <dt>{t(`m05GradingStats_${k}`)}</dt>
                        <dd className="font-semibold">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Resource>
              <a
                className="flex min-h-11 items-center text-sm underline"
                href={`/api/m05/assignments/${statsId}/export.csv`}
              >
                {t("m05GradingCsv")}
              </a>
            </div>
          )}
        </details>
        <details className="max-w-full">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium">
            <Download size={16} />
            {t("m05GradingCsv")}
          </summary>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            {[
              [t("m05GradingFrom"), from, setFrom],
              [t("m05GradingTo"), to, setTo],
            ].map(([k, v, set]) => (
              <label key={String(k)} className={fieldStyle}>
                {String(k)}
                <Input
                  type="date"
                  value={String(v)}
                  onChange={(e) => (set as typeof setTo)(e.target.value)}
                />
              </label>
            ))}
            <a
              className={buttonVariants({ variant: "outline" })}
              href={url + "/export.csv?" + dates}
            >
              {t("m05GradingCsv")}
            </a>
          </div>
        </details>
      </div>
      <DataPanel>
        <div className="hidden max-h-[70vh] overflow-auto md:block">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-20">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-30 min-w-40 border-r border-b bg-muted px-3 py-3 text-left"
                >
                  {t("m05GradingSelectStudent")}
                </th>
                {book.map((a) => (
                  <th
                    key={a.id}
                    scope="col"
                    className="min-w-32 max-w-52 border-b bg-muted px-2 text-left"
                  >
                    <Link
                      href={assignmentHref(a.id)}
                      className="block max-w-48 truncate"
                      title={a.title}
                    >
                      {a.title}
                    </Link>
                    <span className="text-xs font-normal text-muted-foreground">
                      {a.maxScore
                        ? t("m05AssignmentsGradeOutOf", { max: a.maxScore })
                        : t(`m05GradeMode_${a.mode}`)}
                    </span>
                  </th>
                ))}
                <th className="min-w-32 border-b bg-muted px-3">
                  {t("m05GradingFinal")}
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.membershipId} className="hover:bg-muted/30">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 max-w-52 border-r border-b bg-card px-3 text-left wrap-anywhere"
                  >
                    {m.name}
                  </th>
                  {book.map((a) => (
                    <td className="border-b px-1" key={a.id}>
                      <Cell assignment={a} memberId={m.membershipId} />
                    </td>
                  ))}
                  <td className="border-b">
                    <Button
                      variant="ghost"
                      className="min-h-11"
                      onClick={() => setEditing(m)}
                    >
                      <Award />
                      {t("m05GradingFinal")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-2 p-3 md:hidden">
          <label className={fieldStyle}>
            {t("m05GradingSelectStudent")}
            <select
              className={selectStyle}
              value={mobile?.membershipId ?? ""}
              onChange={(e) => setSelected(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.membershipId} value={m.membershipId}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {mobile && (
            <>
              <ul className="divide-y">
                {book.map((a) => (
                  <li
                    className="flex items-center justify-between gap-2 py-2"
                    key={a.id}
                  >
                    <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                      {a.title}
                    </span>
                    <Cell assignment={a} memberId={mobile.membershipId} />
                  </li>
                ))}
              </ul>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => setEditing(mobile)}
              >
                <Award />
                {t("m05GradingFinal")}
                <ChevronRight />
              </Button>
            </>
          )}
        </div>
      </DataPanel>
      {editing && (
        <FinalDialog
          member={editing}
          readOnly={readOnly}
          close={() => setEditing(null)}
        />
      )}
    </div>
  );
}
