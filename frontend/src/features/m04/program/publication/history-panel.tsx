"use client";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Bot, Eye, Loader2, X } from "lucide-react";
import type {
  ProgramPublicContent,
  ProgramReleaseMode,
  ProgramReleaseReason,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { ApiQueryError, apiQueryKey, useApiQuery } from "@/lib/api-query";
import { card, PublicContentPreview } from "../plan-view";
import { Note } from "./dialog-parts";
import { useProgramTime } from "./use-program-time";

type HistoryItem = {
  id: string;
  event: string;
  at: string;
  actorName: string | null;
  system: boolean;
  revisionNo: number | null;
  revisionId: string | null;
  mode: ProgramReleaseMode | null;
  offsetMinutes: number | null;
  dueAt: string | null;
  reasonCode: ProgramReleaseReason | null;
};
type Page = { items: HistoryItem[]; nextCursor: string | null };
type Revision = {
  revision: {
    id: string;
    revisionNo: number;
    content?: ProgramPublicContent;
    overview?: string;
  } | null;
};

/**
 * Lịch sử công bố của một buổi hoặc của tổng quan lớp: mới nhất trước, 20 dòng
 * mỗi lần. Chỉ đọc. Xem lại một bản thì mở ngay dưới dòng đó.
 */
export function HistoryPanel({
  url,
  timezone,
}: {
  url: string;
  timezone: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useProgramTime(timezone);
  const [open, setOpen] = useState<string | null>(null);
  const query = useInfiniteQuery({
    queryKey: [...apiQueryKey(url), "history"],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const result = await apiRequest<Page>(
        pageParam ? `${url}?cursor=${encodeURIComponent(pageParam)}` : url,
      );
      if (!result.ok) throw new ApiQueryError(result.code, result.details);
      return result.data;
    },
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (!query.data)
    return query.error ? (
      <MascotNotice
        variant="error"
        density="compact"
        title={errorText((query.error as ApiQueryError).code)}
        action={
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => void query.refetch()}
          >
            {t("retry")}
          </Button>
        }
      />
    ) : (
      <div className="grid gap-2" aria-busy>
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-16 rounded-xl" />
      </div>
    );
  if (!rows.length)
    return (
      <p className={cn(card, "p-4 text-sm text-muted-foreground")}>
        {t("m04PubHistoryEmpty")}
      </p>
    );
  return (
    <div className="grid gap-3">
      <ol className={cn(card, "divide-y")}>
        {rows.map((row) => {
          const eventKey = `m04PubEvent_${row.event}`;
          const viewing = open === row.id;
          return (
            <li key={row.id} className="grid gap-2 px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="grid min-w-0 gap-0.5">
                  <p className="text-sm font-medium">
                    {t.has(eventKey as "m04PubEvent_published")
                      ? t(eventKey as "m04PubEvent_published")
                      : row.event}
                    {row.revisionNo ? (
                      <span className="font-normal text-muted-foreground">
                        {" · "}
                        {t("m04PubHistoryRevision", { no: row.revisionNo })}
                      </span>
                    ) : null}
                  </p>
                  {row.mode || row.dueAt ? (
                    <p className="text-sm text-muted-foreground">
                      {[
                        row.mode
                          ? time.mode(row.mode, row.offsetMinutes)
                          : null,
                        row.dueAt
                          ? t("m04PubHistoryDue", {
                              time: time.full(row.dueAt),
                            })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                  {row.reasonCode ? (
                    <p className="text-sm text-muted-foreground">
                      {t(`m04PubReason_${row.reasonCode}`)}
                    </p>
                  ) : null}
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {row.system ? (
                      <Bot aria-hidden className="size-3.5 shrink-0" />
                    ) : null}
                    {[
                      row.system ? t("m04PubHistorySystem") : row.actorName,
                      time.full(row.at),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {row.revisionId && row.revisionNo ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0"
                    aria-expanded={viewing}
                    aria-label={
                      viewing
                        ? t("m04PubHistoryClose")
                        : t("m04PubHistoryView", { no: row.revisionNo })
                    }
                    onClick={() => setOpen(viewing ? null : row.id)}
                  >
                    {viewing ? <X /> : <Eye />}
                  </Button>
                ) : null}
              </div>
              {viewing && row.revisionId ? (
                <RevisionView url={url} revisionId={row.revisionId} />
              ) : null}
            </li>
          );
        })}
      </ol>
      {query.hasNextPage ? (
        <Button
          variant="outline"
          className="min-h-11 justify-self-center"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : null}
          {t("m04PubHistoryMore")}
        </Button>
      ) : null}
    </div>
  );
}

function RevisionView({
  url,
  revisionId,
}: {
  url: string;
  revisionId: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const query = useApiQuery<Revision>(
    `${url}?revisionId=${encodeURIComponent(revisionId)}`,
  );
  const revision = query.data?.revision;
  return (
    <div className="rounded-lg border bg-muted/30 p-3 dark:bg-muted/10">
      {revision ? (
        revision.content ? (
          <PublicContentPreview content={revision.content} />
        ) : (
          <p className="text-sm break-words whitespace-pre-line">
            {revision.overview?.trim() || t("m04PubSyllabusEmpty")}
          </p>
        )
      ) : query.error ? (
        <Note tone="error">
          <p>{errorText(query.error.code)}</p>
        </Note>
      ) : (
        <Skeleton className="h-16" />
      )}
    </div>
  );
}
