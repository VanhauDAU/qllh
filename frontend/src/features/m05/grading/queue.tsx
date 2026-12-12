"use client";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ClipboardCheck,
  ArrowRight,
  MessageCircle,
  ChevronDown,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { gradingHref } from "../shared/links";
import { BulkReturnDialog } from "./bulk-return-dialog";
import { Resource, selectStyle, type Queue } from "./resources";
export function QueueScreen() {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t("navGrading")} />
      <Resource<Queue> url="/api/m05/grades/queue">
        {(data, refresh) => <QueueList items={data} refresh={refresh} />}
      </Resource>
    </>
  );
}
function QueueList({
  items,
  refresh,
}: {
  items: Queue;
  refresh: () => Promise<unknown>;
}) {
  const t = useTranslations();
  // Hộp trả hàng loạt nằm ngoài danh sách: bài tập biến mất khỏi hàng chờ sau
  // khi trả xong thì biên nhận vẫn còn.
  const [bulk, setBulk] = useState<Queue[number]>();
  const params = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [klass, setClass] = useState(params.get("lop") ?? "");
  const [filter, setFilter] = useState(params.get("loc") ?? "all");
  const scope = new URLSearchParams();
  if (search) scope.set("q", search);
  if (klass) scope.set("lop", klass);
  if (filter !== "all") scope.set("loc", filter);
  const groups = items.filter(
    (g) =>
      (!klass || g.classId === klass) &&
      g.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()) &&
      (filter === "disputes"
        ? g.disputes.length
        : filter === "drafts"
          ? g.drafts.length
          : filter === "ungraded"
            ? g.ungraded.length
            : true),
  );
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <Input
          aria-label={t("m05GradingSearch")}
          placeholder={t("m05GradingSearch")}
          className="h-11 w-full sm:max-w-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label={t("m05AssignmentsClass")}
          className={selectStyle}
          value={klass}
          onChange={(e) => setClass(e.target.value)}
        >
          <option value="">{t("m05AssignmentsAllClasses")}</option>
          {Array.from(
            new Map(items.map((g) => [g.classId, g.className])),
            ([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ),
          )}
        </select>
        <select
          aria-label={t("m05AssignmentsStageFilter")}
          className={selectStyle}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {["all", "ungraded", "drafts", "disputes"].map((f) => (
            <option key={f} value={f}>
              {t(
                f === "drafts"
                  ? "m05GradingDrafts"
                  : `m05AssignmentsFilter_${f}`,
              )}
            </option>
          ))}
        </select>
      </div>
      <DataPanel>
        {groups.length ? (
          <ul className="divide-y">
            {groups.map((g, index) => {
              const first =
                (filter === "drafts" ? g.drafts[0]?.attemptId : null) ??
                (filter === "ungraded" ? g.ungraded[0] : null) ??
                g.disputes[0]?.attemptId ??
                g.ungraded[0] ??
                g.drafts[0]?.attemptId;
              return (
                <li key={g.id} className="flex items-start gap-3 p-4 sm:gap-4">
                  <span className="hidden size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary sm:grid">
                    <ClipboardCheck />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      {g.className}
                    </p>
                    <h2 className="mt-1 font-semibold wrap-anywhere">
                      {g.title}
                    </h2>
                    <p className="mt-1 text-sm">
                      {t("m05GradingQueueCount", {
                        need: g.stats.ungraded,
                        done: g.stats.returned,
                        total: g.stats.assigned,
                      })}
                    </p>
                    {g.disputes.length > 0 && (
                      <details className="mt-1">
                        <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1 text-sm font-medium text-primary">
                          <MessageCircle size={15} />
                          {t("m05AssignmentsDispute")} · {g.disputes.length}
                          <ChevronDown size={14} />
                        </summary>
                        <ul>
                          {g.disputes.map((d) => (
                            <li key={d.id}>
                              <Link
                                className="inline-flex min-h-11 items-center text-sm underline wrap-anywhere"
                                href={
                                  gradingHref(d.attemptId) +
                                  (scope.size ? "?" + scope : "")
                                }
                              >
                                {d.name} ·{" "}
                                {t("m05SubmissionsAttempt", {
                                  number: d.attemptNumber,
                                })}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <details className="mt-1">
                      <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1 text-sm text-muted-foreground">
                        {t("m05GradingStats")}
                        <ChevronDown size={14} />
                      </summary>
                      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                        {Object.entries(g.stats).map(([k, v]) => (
                          <div key={k}>
                            {t(`m05GradingStats_${k}`)} <b>{v}</b>
                          </div>
                        ))}
                      </div>
                      <a
                        className="inline-flex min-h-11 items-center text-sm underline"
                        href={`/api/m05/assignments/${g.id}/export.csv`}
                      >
                        {t("m05GradingCsv")}
                      </a>
                    </details>
                    {g.drafts.length > 0 && (
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={() => setBulk(g)}
                      >
                        {t("m05GradingBulk")}
                      </Button>
                    )}
                  </div>
                  {first && (
                    <Link
                      className={buttonVariants({
                        variant: index === 0 ? "default" : "outline",
                        className: "min-h-11",
                      })}
                      href={
                        gradingHref(first) + (scope.size ? "?" + scope : "")
                      }
                    >
                      {t("m05AssignmentsGrade")}
                      <ArrowRight size={15} />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title={t("m05GradingEmptyQueue")} mascot="empty" />
        )}
      </DataPanel>
      {bulk && (
        <BulkReturnDialog
          group={bulk}
          live={items.find((g) => g.id === bulk.id)}
          refresh={refresh}
          onClose={() => setBulk(undefined)}
        />
      )}
    </div>
  );
}
