"use client";
import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import type { ProgramBlockReason, SyllabusAction } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { ApiQueryError } from "@/lib/api-query";
import type { ClassSyllabusData } from "../types";
import { ActionFeedback, ConfirmButton, Note } from "./dialog-parts";
import { useConfirmedAction } from "./use-confirmed-action";
import { useProgramTime } from "./use-program-time";

type Versions = {
  expectedSyllabusVersion: number;
  expectedPublicationVersion: number;
  expectedClassVersion: number;
};
type Preview = {
  eligible: boolean;
  reasons: ProgramBlockReason[];
  unchanged: boolean;
  overview: string | null;
  draftSavedAt: string | null;
  previewToken: string | null;
};

const VIEW = {
  PUBLISH_NOW: {
    title: "m04PubSyllabusPublish",
    body: "m04PubSyllabusDescPublish",
    confirm: "m04PubConfirmNow",
    done: "m04PubSyllabusDone",
  },
  HIDE: {
    title: "m04PubSyllabusHideTitle",
    body: "m04PubSyllabusDescHide",
    confirm: "m04PubSyllabusHide",
    done: "m04PubSyllabusHidden",
  },
  SHOW_EXISTING: {
    title: "m04PubSyllabusShowTitle",
    body: "m04PubDescShow",
    confirm: "m04PubSyllabusShow",
    done: "m04PubSyllabusShown",
  },
} as const;

/**
 * Hộp công bố tổng quan lớp (6.6): không chọn giờ, chỉ xem trước rồi xác nhận.
 * Dựng khi mở, gỡ khi đóng.
 */
export function SyllabusDialog({
  classId,
  timezone,
  action: kind,
  flush,
  onClose,
  onDone,
}: {
  classId: string;
  timezone: string;
  action: SyllabusAction;
  flush: () => Promise<boolean>;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const time = useProgramTime(timezone);
  const instance = useId();
  const base = `/api/m04/classes/${encodeURIComponent(classId)}/syllabus`;
  const view = VIEW[kind];
  // Một bước: lưu nốt → đọc phiên bản → xem trước.
  const query = useQuery<
    { versions: Versions; preview: Preview },
    ApiQueryError
  >({
    queryKey: ["syllabus-release", instance],
    queryFn: async () => {
      if (kind === "PUBLISH_NOW" && !(await flush()))
        throw new ApiQueryError("NOT_SAVED");
      const latest = await apiRequest<ClassSyllabusData>(base);
      if (!latest.ok) throw new ApiQueryError(latest.code, latest.details);
      const versions = {
        expectedSyllabusVersion: latest.data.version,
        expectedPublicationVersion: latest.data.publication.version,
        expectedClassVersion: latest.data.classVersion,
      };
      const preview = await apiRequest<Preview>(`${base}/publication/preview`, {
        body: { action: kind, ...versions },
      });
      if (!preview.ok) throw new ApiQueryError(preview.code, preview.details);
      return { versions, preview: preview.data };
    },
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const action = useConfirmedAction({
    url: `${base}/publication/actions`,
    refresh: async () => {
      const before = JSON.stringify(query.data?.versions);
      const fresh = await query.refetch();
      if (!fresh.data || fresh.isError) return null;
      return JSON.stringify(fresh.data.versions) !== before;
    },
    onDone: () => {
      toast.success(t(view.done));
      onDone();
      onClose();
    },
  });
  const preview = query.data?.preview;
  const busy = action.phase === "sending";
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[92dvh] flex-col sm:max-w-lg"
        aria-busy={busy || query.isFetching}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>{t(view.title)}</DialogTitle>
          <DialogDescription>{t(view.body)}</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-1 pb-1">
          <ActionFeedback
            phase={action.phase}
            notice={action.notice}
            onCheck={() => void action.check()}
          />
          {query.error ? (
            <Note tone="error" focus>
              <p>
                {query.error.code === "NOT_SAVED"
                  ? t("m04PubNotSaved")
                  : errorText(query.error.code)}
              </p>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => void query.refetch()}
              >
                {t("retry")}
              </Button>
            </Note>
          ) : !preview ? (
            <Skeleton className="h-32" />
          ) : (
            <>
              {preview.reasons.length ? (
                <Note tone="error">
                  {preview.reasons.map((reason) => (
                    <p key={reason}>
                      {reason === "EMPTY_PUBLIC_CONTENT"
                        ? t("m04PubSyllabusEmpty")
                        : t(
                            reason.endsWith("_STALE")
                              ? "m04PubBlock_STALE"
                              : `m04PubBlock_${reason as "CLASS_NOT_ACTIVE"}`,
                          )}
                    </p>
                  ))}
                </Note>
              ) : null}
              {preview.unchanged ? (
                <Note>
                  <p>{t("m04PubUnchanged")}</p>
                </Note>
              ) : null}
              {preview.overview && kind !== "HIDE" ? (
                <div
                  role="region"
                  aria-label={t("m04PubPreviewToggle")}
                  tabIndex={0}
                  className="max-h-72 overflow-y-auto rounded-lg border p-3 text-sm break-words whitespace-pre-line outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {preview.overview}
                </div>
              ) : null}
              {preview.draftSavedAt && kind === "PUBLISH_NOW" ? (
                <p className="text-xs text-muted-foreground">
                  {t("m04PubSavedAtValue", {
                    time: time.full(preview.draftSavedAt),
                  })}
                </p>
              ) : null}
            </>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={onClose}
          >
            {t("m04PubBack")}
          </Button>
          <ConfirmButton
            busy={busy}
            destructive={kind === "HIDE"}
            disabled={
              query.isFetching ||
              Boolean(query.error) ||
              !preview?.eligible ||
              preview.unchanged ||
              !preview.previewToken ||
              action.phase !== "idle"
            }
            onClick={() =>
              void action.send(
                { action: kind, ...query.data!.versions },
                preview!.previewToken!,
              )
            }
          >
            {t(view.confirm)}
          </ConfirmButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
