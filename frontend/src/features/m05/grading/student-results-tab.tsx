"use client";
import { useTranslations } from "next-intl";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { Resource, type Book, type Final } from "./resources";
import { Cell } from "./gradebook-panel";
import { FinalText } from "./member-results-section";
export function StudentResultsTab({ studentId }: { studentId: string }) {
  const t = useTranslations();
  return (
    <Resource<Book> url={`/api/m05/grades/overview?studentId=${studentId}`}>
      {(book) => {
        const groups = new Map(
          book.flatMap((a) =>
            a.targets.map(
              (r) => [r.student.membershipId, a.className] as const,
            ),
          ),
        );
        return groups.size ? (
          <div className="grid gap-3">
            {Array.from(groups, ([id, name]) => (
              <DataPanel key={id} title={name}>
                <ul className="divide-y px-4">
                  {book
                    .filter((a) =>
                      a.targets.some((r) => r.student.membershipId === id),
                    )
                    .map((a) => (
                      <li
                        key={a.id}
                        className="flex items-center justify-between gap-3"
                      >
                        <span className="min-w-0 text-sm wrap-anywhere">
                          {a.title}
                        </span>
                        <Cell assignment={a} memberId={id} />
                      </li>
                    ))}
                </ul>
                <Resource<Final[]>
                  url={`/api/m05/memberships/${id}/final-evaluation`}
                >
                  {(rows) => {
                    const final = rows.find((r) => r.state === "RETURNED");
                    return (
                      final && (
                        <div className="grid gap-1 bg-muted/40 p-4">
                          <h3 className="text-sm font-semibold">
                            {t("m05GradingFinal")}
                          </h3>
                          <FinalText row={final} />
                        </div>
                      )
                    );
                  }}
                </Resource>
              </DataPanel>
            ))}
          </div>
        ) : (
          <EmptyState title={t("m05GradingEmptyBook")} mascot="empty" />
        );
      }}
    </Resource>
  );
}
