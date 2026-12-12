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
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { gradingHref } from "../shared/links";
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
type Report = { name: string; reason: string | null }[];
function QueueList({
  items,
  refresh,
}: {
  items: Queue;
  refresh: () => Promise<unknown>;
}) {
  const t = useTranslations(),
    error = useErrorText();
  const [report, setReport] = useState<Report>();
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
      {report && (
        <p role="status">
          {t("m05GradingBulkDone", {
            ready: report.filter((r) => !r.reason).length,
            skip: report.filter((r) => r.reason).length,
          })}
          {report
            .filter((r) => r.reason)
            .map((r, i) => (
              <span className="block" key={i}>
                {r.name} · {error(r.reason ?? undefined)}
              </span>
            ))}
        </p>
      )}
      <DataPanel>
        {groups.length ? (
          <ul className="divide-y">
            {groups.map((g, index) => {
              const first =
                (filter === "drafts" ? g.drafts[0]?.attemptId : null) ??
                (filter === "ungraded" ? g.ungraded[0] : null) ??
                g.disputes[0] ??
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
                      <p className="mt-2 flex items-center gap-1 text-sm font-medium text-primary">
                        <MessageCircle size={15} />
                        {t("m05AssignmentsDispute")} · {g.disputes.length}
                      </p>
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
                      <Bulk group={g} refresh={refresh} setReport={setReport} />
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
    </div>
  );
}
function Bulk({
  group,
  refresh,
  setReport,
}: {
  group: Queue[number];
  refresh: () => Promise<unknown>;
  setReport: (r: Report) => void;
}) {
  const t = useTranslations(),
    error = useErrorText();
  const [open, setOpen] = useState(false);
  const key = useIdempotencyKey();
  const ready = group.drafts.filter((d) => !d.reason);
  const skip = group.drafts.filter((d) => d.reason);
  return (
    <>
      <Button
        variant="outline"
        className="min-h-11"
        onClick={() => setOpen(true)}
      >
        {t("m05GradingBulk")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={t("m05GradingBulk")}
        submitLabel={t("m05GradingReturn")}
        reason={false}
        description={t("m05GradingBulkCount", {
          ready: ready.length,
          skip: skip.length,
        })}
        onSubmit={async () => {
          if (!ready.length) {
            setReport(skip);
            return { ok: true, data: null };
          }
          const res = await apiRequest<
            { id: string; ok: boolean; reason: string | null }[]
          >("/api/m05/grades/return-bulk", {
            idempotencyKey: key.keyFor(ready.map((d) => [d.id, d.version])),
            body: {
              items: ready.map((d) => ({
                gradeId: d.id,
                expectedVersion: d.version,
              })),
            },
          });
          if (res.ok) {
            setReport([
              ...skip,
              ...res.data.map((r) => ({
                name: ready.find((d) => d.id === r.id)!.name,
                reason: r.reason,
              })),
            ]);
            void refresh();
          }
          return res;
        }}
      >
        {skip.map((d) => (
          <p key={d.id}>
            {d.name} · {error(d.reason ?? undefined)}
          </p>
        ))}
      </ActionDialog>
    </>
  );
}
