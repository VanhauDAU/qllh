"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardList, Search } from "lucide-react";
import { assignmentKinds } from "@qllh/domain";
import { assignmentStages, type AssignmentStage } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { LoadError } from "@/features/m02/classrooms/list-parts";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { TabScroller } from "@/features/portals/shared/tab-scroller";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { AssignmentList } from "./assignment-list";
import { ASSIGNMENTS_API, type AssignmentListView } from "./types";

const PAGE = 25;

export function AssignmentListSkeleton() {
  return (
    <div className="grid gap-3 p-4" aria-busy>
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-14" />
      ))}
    </div>
  );
}

/**
 * Danh sách bài tập kèm bộ lọc: chip trạng thái, loại, hạn, tìm kiếm. Dùng cho
 * menu Bài tập (có lọc lớp) và tab Bài tập của một lớp (`classId`).
 */
export function AssignmentsBrowser({
  classId,
  emptyAction,
}: {
  classId?: string;
  /** Nút hiện trong màn trống khi chưa có bài nào. */
  emptyAction?: React.ReactNode;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [stage, setStage] = useState<AssignmentStage | "">("");
  const [kind, setKind] = useState("");
  const [due, setDue] = useState("");
  const [filterClass, setFilterClass] = useState("");
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const change = (apply: () => void) => {
    setLimit(PAGE);
    apply();
  };

  const params = new URLSearchParams({ limit: String(limit) });
  const inClass = classId ?? filterClass;
  if (inClass) params.set("classId", inClass);
  if (stage) params.set("stage", stage);
  if (kind) params.set("kind", kind);
  if (due) params.set("due", due);
  if (q) params.set("q", q);
  const list = useApiQuery<AssignmentListView>(`${ASSIGNMENTS_API}?${params}`, {
    keepPrevious: true,
  });
  useLiveRefresh(["assignments", "grading"], () => list.refetch());
  const classes = useApiQuery<{
    items: Array<{ id: string; name: string }>;
  }>(classId ? null : "/api/m02/classes?limit=100&sort=name");

  const data = list.data;
  const filtered = Boolean(stage || kind || due || q || filterClass);
  const all = data
    ? assignmentStages.reduce((sum, key) => sum + data.stages[key], 0)
    : 0;
  const chips = [
    { id: "" as const, label: t("m05AssignmentsStageAll"), count: all },
    ...assignmentStages.map((id) => ({
      id,
      label: t(`m05AssignmentsStage_${id}`),
      count: data?.stages[id] ?? 0,
    })),
  ];

  return (
    <DataPanel>
      <div className="grid grid-cols-1 gap-3 border-b p-3 sm:p-4">
        <TabScroller label={t("m05AssignmentsStageFilter")}>
          <ul className="flex min-w-max gap-1.5">
            {chips.map((chip) => {
              const active = stage === chip.id;
              return (
                <li key={chip.id || "all"}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => change(() => setStage(chip.id))}
                    className={cn(
                      "flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-background hover:bg-muted",
                    )}
                  >
                    {chip.label}
                    {data ? (
                      <span
                        className={cn(
                          "text-xs tabular-nums",
                          active ? "opacity-90" : "text-muted-foreground",
                        )}
                      >
                        {chip.count}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </TabScroller>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <form
            role="search"
            className="relative col-span-2 sm:min-w-52 sm:flex-1"
            onSubmit={(event) => {
              event.preventDefault();
              change(() => setQ(draft.trim()));
            }}
          >
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={draft}
              aria-label={t("m05AssignmentsSearch")}
              placeholder={t("m05AssignmentsSearch")}
              className="pl-8"
              onChange={(event) => {
                setDraft(event.target.value);
                // Xóa trắng ô tìm (nút ×) thì trở về danh sách đầy đủ ngay.
                if (!event.target.value) change(() => setQ(""));
              }}
            />
          </form>
          {classId ? null : (
            <NativeSelect
              aria-label={t("m05AssignmentsClass")}
              className="col-span-2 w-full sm:w-auto sm:max-w-56"
              value={filterClass}
              onChange={(event) =>
                change(() => setFilterClass(event.target.value))
              }
            >
              <NativeSelectOption value="">
                {t("m05AssignmentsAllClasses")}
              </NativeSelectOption>
              {(classes.data?.items ?? []).map((item) => (
                <NativeSelectOption key={item.id} value={item.id}>
                  {item.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
          <NativeSelect
            aria-label={t("m05AssignmentsKind")}
            className="w-full sm:w-auto"
            value={kind}
            onChange={(event) => change(() => setKind(event.target.value))}
          >
            <NativeSelectOption value="">
              {t("m05AssignmentsAllKinds")}
            </NativeSelectOption>
            {assignmentKinds.map((item) => (
              <NativeSelectOption key={item} value={item}>
                {t(`m05Kind_${item}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t("m05AssignmentsDue")}
            className="w-full sm:w-auto"
            value={due}
            onChange={(event) => change(() => setDue(event.target.value))}
          >
            <NativeSelectOption value="">
              {t("m05AssignmentsDueAny")}
            </NativeSelectOption>
            <NativeSelectOption value="SOON">
              {t("m05AssignmentsDueSoon")}
            </NativeSelectOption>
            <NativeSelectOption value="PAST">
              {t("m05AssignmentsDueOver")}
            </NativeSelectOption>
            <NativeSelectOption value="NONE">
              {t("m05AssignmentsDueNone")}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      {list.isPending ? (
        <AssignmentListSkeleton />
      ) : !data ? (
        <div className="p-4">
          <LoadError
            message={errorText(list.error?.code)}
            onRetry={() => void list.refetch()}
          />
        </div>
      ) : data.items.length === 0 ? (
        <div className="pb-6 text-center">
          <EmptyState
            icon={ClipboardList}
            mascot={filtered ? "thinking" : "empty"}
            title={
              filtered
                ? t("m05AssignmentsNoMatch")
                : t("m05AssignmentsEmptyTitle")
            }
            description={
              filtered
                ? t("m05AssignmentsNoMatchHint")
                : t("m05AssignmentsEmptyHint")
            }
          />
          {filtered ? null : emptyAction}
        </div>
      ) : (
        <div
          aria-busy={list.isPlaceholderData}
          className={cn(
            list.isPlaceholderData && "opacity-60 transition-opacity",
          )}
        >
          <AssignmentList
            rows={data.items}
            now={data.now}
            showClass={!classId}
          />
          {data.nextCursor && limit < 100 ? (
            <div className="border-t p-3 text-center">
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => setLimit(Math.min(limit + PAGE, 100))}
              >
                {t("m05AssignmentsShowMore")}
              </Button>
            </div>
          ) : data.nextCursor ? (
            <p className="border-t px-4 py-3 text-center text-xs text-muted-foreground">
              {t("m05AssignmentsNarrow", {
                shown: data.items.length,
                total: data.total,
              })}
            </p>
          ) : null}
        </div>
      )}
    </DataPanel>
  );
}
