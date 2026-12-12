"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpenCheck, ChevronDown, Link2, Plus, Unlink } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { LESSON_ASSIGNMENTS_ANCHOR } from "../shared/links";
import { rowHref } from "./assignment-list";
import { useCreateAssignment } from "./create-dialog";
import { KIND_ICON, StageBadge, useAssignmentText } from "./labels";
import {
  assignmentApi,
  ASSIGNMENTS_API,
  type AssignmentListView,
  type AssignmentRowView,
} from "./types";

/**
 * "Bài tập" của một buổi trong tab Chương trình (Q03): liệt kê và dẫn tới, tạo
 * bài cho buổi, gắn bài có sẵn của lớp, gỡ khỏi buổi (không hủy bài).
 */
export function LessonAssignmentsSection({
  classId,
  lessonId,
  lessonCode,
  editable,
}: {
  classId: string;
  lessonId: string;
  lessonCode: string;
  editable: boolean;
}) {
  const t = useTranslations();
  const text = useAssignmentText();
  const errorText = useErrorText();
  const { create, pending } = useCreateAssignment();
  const [linking, setLinking] = useState(false);
  const [removing, setRemoving] = useState<AssignmentRowView | null>(null);
  const query = useApiQuery<AssignmentListView>(
    `${ASSIGNMENTS_API}?lessonId=${encodeURIComponent(lessonId)}&limit=100`,
    { keepPrevious: true },
  );
  useLiveRefresh(["assignments", "grading"], () => query.refetch());
  const rows = query.data?.items;
  // Mục này hiện sau khi giáo án tải xong nên trình duyệt không tự cuộn tới.
  const section = useRef<HTMLElement>(null);
  const ready = Boolean(rows);
  useEffect(() => {
    if (ready && window.location.hash === `#${LESSON_ASSIGNMENTS_ANCHOR}`)
      section.current?.scrollIntoView({ block: "center" });
  }, [ready, lessonId]);
  const move = (row: AssignmentRowView, target: string | null) =>
    apiRequest(assignmentApi(row.id), {
      method: "PATCH",
      body: { expectedVersion: row.version, lessonId: target },
    });
  return (
    <section
      ref={section}
      id={LESSON_ASSIGNMENTS_ANCHOR}
      className="min-w-0 scroll-mt-24 space-y-2 border-t pt-4"
      aria-labelledby={`lesson-assignments-${lessonId}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3
          id={`lesson-assignments-${lessonId}`}
          className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase"
        >
          <BookOpenCheck aria-hidden className="size-3.5" />
          {t("m04ProgramHomework")}
          {rows?.length ? (
            <span className="tabular-nums">({rows.length})</span>
          ) : null}
        </h3>
        {editable ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={pending}
              render={<Button variant="ghost" size="sm" className="min-h-9" />}
            >
              <Plus aria-hidden />
              {t("m05AssignmentsAdd")}
              <ChevronDown aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem
                onClick={() => void create({ classId, lessonId })}
              >
                <Plus aria-hidden />
                {t("m05AssignmentsCreateForLesson")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setLinking(true)}>
                <Link2 aria-hidden />
                {t("m05AssignmentsLinkExisting")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {!rows ? (
        query.error ? (
          <p className="text-sm text-muted-foreground">
            {errorText(query.error.code)}
          </p>
        ) : (
          <Skeleton className="h-12" />
        )
      ) : rows.length ? (
        <ul className="grid gap-2">
          {rows.map((row) => {
            const Icon = KIND_ICON[row.kind];
            return (
              <li
                key={row.id}
                className="flex items-center gap-2 rounded-lg border p-2"
              >
                <Link
                  href={rowHref(row)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-medium break-words">
                        {row.title || t("m05AssignmentsUntitled")}
                      </span>
                      {row.stage === "OPEN" ? null : (
                        <StageBadge stage={row.stage} />
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {[
                        text.due(row.dueAt, row.class.timezone),
                        row.counts.assigned
                          ? t("m05AssignmentsSubmittedOf", {
                              submitted: row.counts.submitted,
                              assigned: row.counts.assigned,
                            })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </Link>
                {editable && row.stage !== "WITHDRAWN" ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0"
                    title={t("m05AssignmentsUnlink")}
                    aria-label={t("m05AssignmentsUnlinkNamed", {
                      name: row.title || row.code,
                    })}
                    onClick={() => setRemoving(row)}
                  >
                    <Unlink aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("m05AssignmentsLessonEmpty")}
        </p>
      )}
      {linking ? (
        <LinkDialog
          classId={classId}
          lessonCode={lessonCode}
          onOpenChange={setLinking}
          onPick={(row) => move(row, lessonId)}
          onDone={() => void query.refetch()}
        />
      ) : null}
      {removing ? (
        <ActionDialog
          open
          onOpenChange={() => setRemoving(null)}
          title={t("m05AssignmentsUnlinkNamed", {
            name: removing.title || removing.code,
          })}
          description={t("m05AssignmentsUnlinkHint")}
          submitLabel={t("m05AssignmentsUnlink")}
          successText={t("m05AssignmentsUnlinked")}
          reason={false}
          onSubmit={async () => {
            const result = await move(removing, null);
            void query.refetch();
            return result;
          }}
        />
      ) : null}
    </section>
  );
}

/** Gắn bài của lớp chưa thuộc buổi nào. */
function LinkDialog({
  classId,
  lessonCode,
  onOpenChange,
  onPick,
  onDone,
}: {
  classId: string;
  lessonCode: string;
  onOpenChange: (open: boolean) => void;
  onPick: (row: AssignmentRowView) => ReturnType<typeof apiRequest>;
  onDone: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [picked, setPicked] = useState<string[]>([]);
  const query = useApiQuery<AssignmentListView>(
    `${ASSIGNMENTS_API}?classId=${encodeURIComponent(classId)}&withoutLesson=true&limit=100`,
  );
  const rows = query.data?.items.filter((row) => row.stage !== "WITHDRAWN");
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsLinkExisting")}
      description={t("m05AssignmentsLinkHint", { code: lessonCode })}
      submitLabel={t("m05AssignmentsLinkSubmit", { count: picked.length })}
      successText={t("m05AssignmentsLinked")}
      reason={false}
      onSubmit={async () => {
        const chosen = (rows ?? []).filter((row) => picked.includes(row.id));
        if (!chosen.length) {
          toast.error(t("m05AssignmentsLinkNone"));
          return { ok: false, code: "HANDLED" };
        }
        for (const row of chosen) {
          const result = await onPick(row);
          if (!result.ok) {
            // Một số bài có thể đã gắn xong: làm mới rồi mới báo lỗi.
            onDone();
            void query.refetch();
            toast.error(
              result.details?.reason === "LESSON_FULL"
                ? t("m05AssignmentsLessonFull")
                : errorText(result.code),
            );
            return { ok: false, code: "HANDLED" };
          }
        }
        onDone();
        return { ok: true, data: null };
      }}
    >
      {rows?.length ? (
        <ul className="max-h-80 divide-y overflow-y-auto overscroll-contain rounded-lg border">
          {rows.map((row) => (
            <li key={row.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={picked.includes(row.id)}
                  onChange={() =>
                    setPicked(
                      picked.includes(row.id)
                        ? picked.filter((id) => id !== row.id)
                        : [...picked, row.id],
                    )
                  }
                />
                <span className="min-w-0 flex-1 break-words">
                  {row.title || t("m05AssignmentsUntitled")}
                  <span className="block font-mono text-xs text-muted-foreground">
                    {row.code}
                  </span>
                </span>
                <StageBadge stage={row.stage} />
              </label>
            </li>
          ))}
        </ul>
      ) : rows ? (
        <p className="text-sm text-muted-foreground">
          {t("m05AssignmentsLinkEmpty")}
        </p>
      ) : query.error ? (
        <p className="text-sm text-muted-foreground">
          {errorText(query.error.code)}
        </p>
      ) : (
        <Skeleton className="h-24" />
      )}
    </ActionDialog>
  );
}
