"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpenCheck } from "lucide-react";
import { assignmentHref } from "../shared/links";
import { Resource, type Book } from "./resources";
import { Cell } from "./gradebook-panel";
export function LessonHomeworkPanel({
  lessonId,
  membershipId,
}: {
  lessonId: string;
  membershipId: string | null;
}) {
  const t = useTranslations();
  return (
    <section className="grid gap-1">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <BookOpenCheck className="size-4 text-primary" />
        {t("m04FbHomework")}
      </h3>
      <Resource<Book> url={`/api/m05/grades/overview?lessonId=${lessonId}`}>
        {(book) =>
          book.length ? (
            <ul className="divide-y">
              {book.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-1 text-sm"
                >
                  <Link
                    className="inline-flex min-h-11 items-center wrap-anywhere"
                    href={assignmentHref(a.id)}
                  >
                    {a.title}
                  </Link>
                  {membershipId && (
                    <Cell assignment={a} memberId={membershipId} />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2 text-sm text-muted-foreground">
              {t("m05GradingEmptyBook")}
            </p>
          )
        }
      </Resource>
    </section>
  );
}
