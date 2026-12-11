"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BookOpenText, CalendarDays, ExternalLink, Users } from "lucide-react";
import { toast } from "@qllh/ui/components/sonner";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText, type ApiResult } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { hasUsage, useInUseText } from "./document-actions";
import type { DetailView } from "./document-detail";
import type { DocumentRowView } from "./types";

type Usage = DetailView["usage"];
type Places = {
  row: DocumentRowView;
  shares: Usage["shares"];
  lessons: Usage["lessons"];
  journals: Usage["journals"];
};

/** Nơi đang chặn vào thùng rác (thiết kế 8.6), cùng quy tắc `blockingUsage`. */
function blocking(row: DocumentRowView, usage: Usage): Places {
  return {
    row,
    shares: usage.shares.filter(
      (share) =>
        !share.revokedAt &&
        (share.state === "ACTIVE" || share.state === "SCHEDULED"),
    ),
    lessons: usage.lessons,
    journals: usage.journals.filter((row) => row.where === "PUBLISHED"),
  };
}

/**
 * "Chuyển vào thùng rác" kiểu "gỡ rồi xóa": liệt kê nơi tài liệu đang dùng
 * (chia sẻ cho lớp, gắn vào buổi) với ô tick — mặc định chọn hết — để gỡ và
 * chuyển vào thùng rác trong một lần. Nhật ký đã đăng không gỡ ở đây được (phải
 * sửa nhật ký) nên chỉ hiện kèm liên kết. Tài liệu còn nơi chưa gỡ thì giữ lại
 * và báo rõ.
 */
export function TrashDialog({
  rows,
  onOpenChange,
  onDone,
}: {
  rows: DocumentRowView[];
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const inUseText = useInUseText();
  const [places, setPlaces] = useState<Places[] | null>(null);
  const [failed, setFailed] = useState(false);
  /** Khóa `s:<shareId>` / `l:<lessonDocumentId>` đã bỏ chọn (mặc định chọn hết). */
  const [kept, setKept] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    void Promise.all(
      rows.map((row) =>
        apiRequest<DetailView>(
          `/api/m04/documents/${encodeURIComponent(row.id)}`,
        ),
      ),
    ).then((results) => {
      if (cancelled) return;
      if (results.some((result) => !result.ok)) return setFailed(true);
      setPlaces(
        results.map((result, index) =>
          blocking(rows[index]!, (result as { data: DetailView }).data.usage),
        ),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [rows]);

  const used = (places ?? []).filter(
    (item) => item.shares.length || item.lessons.length || item.journals.length,
  );
  const stuck = used.filter(
    (item) =>
      item.journals.length ||
      item.shares.some((share) => kept.has(`s:${share.id}`)) ||
      item.lessons.some((lesson) => kept.has(`l:${lesson.id}`)),
  );
  const toggle = (key: string, checked: boolean) =>
    setKept((current) => {
      const next = new Set(current);
      if (checked) next.delete(key);
      else next.add(key);
      return next;
    });

  async function submit(): Promise<ApiResult> {
    // Chưa tải được nơi dùng: gửi như cũ, máy chủ vẫn chặn và báo nơi dùng.
    const targets = places ?? rows.map((row) => ({ row }) as Places);
    let succeeded = 0;
    let firstError: ApiResult | null = null;
    for (const item of targets) {
      const shareIds = (item.shares ?? [])
        .filter((share) => !kept.has(`s:${share.id}`))
        .map((share) => share.id);
      const lessonDocumentIds = (item.lessons ?? [])
        .filter((lesson) => !kept.has(`l:${lesson.id}`))
        .map((lesson) => lesson.id);
      const result = await apiRequest(
        `/api/m04/documents/${encodeURIComponent(item.row.id)}/trash`,
        {
          body:
            shareIds.length || lessonDocumentIds.length
              ? {
                  release: {
                    shareIds,
                    lessonDocumentIds,
                    reason: t("m04LibraryTrashReleaseReason"),
                  },
                }
              : {},
        },
      );
      if (result.ok) succeeded += 1;
      else firstError ??= result;
    }
    if (succeeded) {
      toast.success(t("m04LibraryTrashDone", { count: succeeded }));
      onDone();
    }
    if (firstError && !firstError.ok) {
      toast.error(
        hasUsage(firstError.details)
          ? inUseText(firstError.details)
          : succeeded
            ? t("m04LibraryBulkPartial", {
                ok: succeeded,
                failed: targets.length - succeeded,
                reason: errorText(firstError.code),
              })
            : errorText(firstError.code),
      );
      if (!succeeded) return { ok: false, code: "HANDLED" };
    }
    return { ok: true, data: null };
  }

  const option = (
    key: string,
    icon: React.ReactNode,
    label: string,
    detail: string,
  ) => (
    <li key={key}>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/60">
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-primary"
          checked={!kept.has(key)}
          onChange={(event) => toggle(key, event.target.checked)}
        />
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4">
          {icon}
        </span>
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-sm font-medium">{label}</span>
          <span className="truncate text-xs text-muted-foreground">
            {detail}
          </span>
        </span>
      </label>
    </li>
  );

  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m04LibraryTrashTitle", { count: rows.length })}
      description={
        used.length
          ? t("m04LibraryTrashReleaseHint")
          : t("m04LibraryTrashHintFree")
      }
      submitLabel={
        used.length
          ? t("m04LibraryTrashReleaseSubmit")
          : t("m04LibraryTrashSubmit")
      }
      successText={false}
      destructive
      reason={false}
      size={used.length ? "wide" : "default"}
      onSubmit={submit}
    >
      {!places && !failed ? (
        <div className="grid gap-2" aria-busy>
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
      ) : used.length ? (
        <div className="grid max-h-[50vh] gap-3 overflow-y-auto">
          {used.map((item) => (
            <section key={item.row.id} className="grid gap-1">
              {rows.length > 1 ? (
                <h3 className="truncate px-2 text-sm font-semibold">
                  {item.row.name}
                </h3>
              ) : null}
              <ul className="grid gap-0.5">
                {item.shares.map((share) =>
                  option(
                    `s:${share.id}`,
                    <Users />,
                    t("m04LibraryTrashRevokeClass", { name: share.className }),
                    t("m04LibraryTrashRevokeClassHint"),
                  ),
                )}
                {item.lessons.map((lesson) =>
                  option(
                    `l:${lesson.id}`,
                    <CalendarDays />,
                    t("m04LibraryTrashDetachLesson", {
                      name: lesson.lessonTitle
                        ? `${lesson.lessonCode} · ${lesson.lessonTitle}`
                        : lesson.lessonCode,
                    }),
                    `${lesson.className} · ${formatDate(lesson.lessonStartsAt, locale)}`,
                  ),
                )}
                {item.journals.map((journal) => (
                  <li
                    key={journal.journalId}
                    className="flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5"
                  >
                    <span aria-hidden className="size-4 shrink-0" />
                    <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4">
                      <BookOpenText />
                    </span>
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate text-sm font-medium">
                        {t("m04LibraryInUseJournal", {
                          code: journal.journalCode,
                        })}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t("m04LibraryTrashJournalHint")}
                      </span>
                    </span>
                    <Link
                      href={`/giaovien/nhat-ky/${encodeURIComponent(journal.journalId)}`}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-2 text-sm text-primary hover:bg-muted"
                    >
                      {t("m04LibraryTrashOpenJournal")}
                      <ExternalLink aria-hidden className="size-3.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : null}
      {stuck.length ? (
        <p
          role="status"
          className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
        >
          {t("m04LibraryTrashKeptHint", { count: stuck.length })}
        </p>
      ) : null}
    </ActionDialog>
  );
}
