"use client";

import { useDeferredValue, useId, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarDays,
  Download,
  Eye,
  FolderOpen,
  Paperclip,
  School,
  Search,
  X,
} from "lucide-react";
import { detectExternalProvider, formatGroups } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { PageHeader } from "@/features/portals/shared/page-header";
import { QueryLink } from "@/features/portals/shared/query-link";
import { MascotNotice } from "@/features/mascot";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { formatBytes, formatDate } from "@/lib/format";
import { FilePreview } from "../shared/file-preview";
import { FormatTile, useGroupLabel } from "./library-parts";
import type { LibraryGroup } from "./types";

type MemberDocument = {
  shareId: string;
  membershipId: string;
  classId: string;
  className: string;
  code: string;
  title: string;
  description: string | null;
  kind: "FILE" | "LINK";
  group: LibraryGroup | null;
  bytes: number | null;
  allowDownload: boolean;
  canPreview: boolean;
  externalUrl: string | null;
  externalProvider: "YOUTUBE" | "DRIVE" | "OTHER" | null;
  sharedAt: string;
  expiresAt: string | null;
  lessons: Array<{
    id: string;
    code: string;
    title: string | null;
    startsAt: string;
  }>;
};
type MemberDocuments = {
  classes: Array<{
    membershipId: string;
    classId: string;
    className: string;
    mode: "LIVE" | "SNAPSHOT";
  }>;
  completed: boolean;
  items: MemberDocument[];
};

const fileSrc = (row: MemberDocument, download = false) =>
  `/api/m04/me/shares/${encodeURIComponent(row.shareId)}/file?${new URLSearchParams(
    {
      membershipId: row.membershipId,
      ...(download ? { download: "1" } : {}),
    },
  )}`;

/**
 * Danh sách tài liệu của học viên (thiết kế 12.4): chỉ tài liệu được chia sẻ
 * cho lớp mình; xem trực tiếp, tải xuống khi giáo viên cho phép; gắn với buổi
 * học nào. Không có thư mục, ghi chú nội bộ hay lịch sử phiên bản.
 */
export function MemberDocumentsList({
  membershipId,
  showClassFilter,
}: {
  membershipId?: string;
  showClassFilter: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const groupLabel = useGroupLabel();
  const ids = { q: useId(), format: useId(), class: useId() };
  const [q, setQ] = useState("");
  const [format, setFormat] = useState("");
  const [classFilter, setClassFilter] = useState(membershipId ?? "");
  const query = useDeferredValue(q.trim());
  const params = new URLSearchParams();
  if (classFilter) params.set("membershipId", classFilter);
  if (query) params.set("q", query);
  if (format) params.set("format", format);
  const list = useApiQuery<MemberDocuments>(`/api/m04/me/documents?${params}`, {
    keepPrevious: true,
  });
  const [open, setOpen] = useState<MemberDocument | null>(null);
  const urlLesson = useSearchParams().get("lessonId");
  const lessonFilter = membershipId ? urlLesson : null;
  const data = list.data;

  if (!data && list.error)
    return (
      <MascotNotice
        variant="error"
        density="compact"
        title={errorText(list.error.code)}
        action={
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => void list.refetch()}
          >
            {t("retry")}
          </Button>
        }
      />
    );

  const multipleClasses = (data?.classes.length ?? 0) > 1;
  const filtered = Boolean(query || format || lessonFilter);
  // Lọc theo buổi phía client để dùng chung cache với tab Lịch học.
  const visible = (data?.items ?? []).filter(
    (row) =>
      !lessonFilter || row.lessons.some((lesson) => lesson.id === lessonFilter),
  );
  // Tài liệu gắn buổi nhóm theo buổi (mới nhất trước); còn lại là dùng chung.
  const byLesson = new Map<
    string,
    {
      lesson: MemberDocument["lessons"][number];
      className: string;
      items: MemberDocument[];
    }
  >();
  const shared: MemberDocument[] = [];
  for (const row of visible) {
    if (!row.lessons.length) shared.push(row);
    for (const lesson of row.lessons) {
      if (lessonFilter && lesson.id !== lessonFilter) continue;
      const group = byLesson.get(lesson.id) ?? {
        lesson,
        className: row.className,
        items: [],
      };
      group.items.push(row);
      byLesson.set(lesson.id, group);
    }
  }
  const groups = [...byLesson.values()].sort(
    (a, b) =>
      new Date(b.lesson.startsAt).getTime() -
      new Date(a.lesson.startsAt).getTime(),
  );
  const tile = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(new Date(value));
  // Chip buổi trên thẻ: bỏ buổi của nhóm đang hiện.
  const otherLessons = (row: MemberDocument, currentLesson?: string) =>
    row.lessons.filter((lesson) => lesson.id !== currentLesson);
  const card = (row: MemberDocument, currentLesson?: string) => (
    <li
      key={`${currentLesson ?? "chung"}:${row.shareId}`}
      className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-colors hover:border-primary/40"
    >
      <div className="flex flex-1 items-start gap-3 p-4">
        <FormatTile
          group={row.group ?? (row.kind === "LINK" ? "LINK" : null)}
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="leading-snug font-semibold break-words">{row.title}</p>
          <p className="text-xs text-muted-foreground">
            {[
              groupLabel(row.group ?? (row.kind === "LINK" ? "LINK" : null)),
              row.bytes !== null && row.kind === "FILE"
                ? formatBytes(row.bytes, locale)
                : null,
              t("m04LibraryStudentSharedOn", {
                date: formatDate(row.sharedAt, locale),
              }),
              row.expiresAt
                ? t("m04LibraryStudentUntil", {
                    date: formatDate(row.expiresAt, locale),
                  })
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {row.description ? (
            <p className="line-clamp-3 text-sm whitespace-pre-line text-foreground/90">
              {row.description}
            </p>
          ) : null}
          {(multipleClasses && !membershipId) ||
          otherLessons(row, currentLesson).length ? (
            <p className="flex flex-wrap gap-1.5 pt-0.5">
              {multipleClasses && !membershipId ? (
                <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  <School aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">{row.className}</span>
                </span>
              ) : null}
              {otherLessons(row, currentLesson).map((lesson) => (
                <span
                  key={lesson.id}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs"
                >
                  <CalendarDays aria-hidden className="size-3" />
                  {lesson.title || lesson.code} ·{" "}
                  {formatDate(lesson.startsAt, locale)}
                </span>
              ))}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex gap-2 border-t bg-muted/30 px-4 py-2.5">
        <Button
          variant="outline"
          className="min-h-11 flex-1 bg-background sm:min-h-9"
          onClick={() => {
            if (
              row.kind === "LINK" &&
              row.externalUrl &&
              !detectExternalProvider(row.externalUrl).embedUrl
            ) {
              window.open(row.externalUrl, "_blank", "noopener,noreferrer");
              return;
            }
            setOpen(row);
          }}
        >
          <Eye aria-hidden />
          {row.kind === "LINK"
            ? t("m04LibraryOpenLink")
            : t("m04LibraryOpenPreview")}
        </Button>
        {row.kind === "FILE" && row.allowDownload ? (
          <a
            href={fileSrc(row, true)}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-muted sm:min-h-9"
          >
            <Download aria-hidden className="size-4" />
            {t("m04PreviewDownload")}
          </a>
        ) : null}
      </div>
    </li>
  );

  return (
    <div className="grid gap-4">
      {data?.completed ? (
        <p
          role="status"
          className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm"
        >
          {t("m04LibraryStudentCompleted")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 shadow-xs">
        <div className="grid min-w-48 flex-1 gap-1">
          <label
            htmlFor={ids.q}
            className="text-xs font-medium text-muted-foreground"
          >
            {t("m04LibrarySearch")}
          </label>
          <div className="relative">
            <Search
              aria-hidden
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id={ids.q}
              type="search"
              className="min-h-11 pl-9"
              value={q}
              maxLength={100}
              onChange={(event) => setQ(event.target.value)}
            />
          </div>
        </div>
        {showClassFilter && multipleClasses ? (
          <div className="grid gap-1">
            <label
              htmlFor={ids.class}
              className="text-xs font-medium text-muted-foreground"
            >
              {t("m04LibraryStudentClass")}
            </label>
            <NativeSelect
              id={ids.class}
              className="min-h-11"
              value={classFilter}
              onChange={(event) => setClassFilter(event.target.value)}
            >
              <NativeSelectOption value="">
                {t("m04LibraryStudentAllClasses")}
              </NativeSelectOption>
              {data?.classes.map((row) => (
                <NativeSelectOption
                  key={row.membershipId}
                  value={row.membershipId}
                >
                  {row.className}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div className="grid gap-1">
          <label
            htmlFor={ids.format}
            className="text-xs font-medium text-muted-foreground"
          >
            {t("m04LibraryFormat")}
          </label>
          <NativeSelect
            id={ids.format}
            className="min-h-11"
            value={format}
            onChange={(event) => setFormat(event.target.value)}
          >
            <NativeSelectOption value="">
              {t("m04LibraryAllFormats")}
            </NativeSelectOption>
            {formatGroups.map((group) => (
              <NativeSelectOption key={group} value={group}>
                {t(`m04FormatGroup_${group}`)}
              </NativeSelectOption>
            ))}
            <NativeSelectOption value="LINK">
              {t("m04LibraryLink")}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      {!data ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      ) : visible.length ? (
        <div className="grid gap-6" aria-busy={list.isFetching}>
          {lessonFilter ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm">
              <Paperclip aria-hidden className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1">
                {t("studentDocumentsLessonFilter", {
                  lesson: groups[0]
                    ? `${groups[0].lesson.title || groups[0].lesson.code} · ${formatDate(groups[0].lesson.startsAt, locale)}`
                    : "",
                })}
              </span>
              <QueryLink
                href="?tab=tai-lieu"
                replace
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 font-medium text-primary hover:bg-primary/10"
              >
                <X aria-hidden className="size-4" />
                {t("studentDocumentsShowAll")}
              </QueryLink>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {t("studentDocumentsCount", { count: data.items.length })}
            </p>
          )}
          {groups.map((group) => (
            <section key={group.lesson.id} className="grid gap-3">
              <h2 className="flex items-center gap-3">
                <span className="grid w-12 shrink-0 justify-items-center rounded-lg border bg-card py-1 leading-none">
                  <span className="text-[10px] font-medium text-muted-foreground uppercase">
                    {tile(group.lesson.startsAt, { weekday: "short" })}
                  </span>
                  <span className="mt-0.5 text-lg font-semibold tabular-nums">
                    {tile(group.lesson.startsAt, { day: "numeric" })}
                  </span>
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-semibold">
                    {group.lesson.title || t("studentDocumentsLesson")}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <span className="font-mono">{group.lesson.code}</span> ·{" "}
                    {formatDate(group.lesson.startsAt, locale)}
                    {multipleClasses && !membershipId
                      ? ` · ${group.className}`
                      : ""}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary tabular-nums">
                  {t("studentDocumentsCount", { count: group.items.length })}
                </span>
              </h2>
              <ul className="grid gap-3 md:grid-cols-2">
                {group.items.map((row) => card(row, group.lesson.id))}
              </ul>
            </section>
          ))}
          {shared.length ? (
            <section className="grid gap-3">
              <h2 className="flex items-center gap-3">
                <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <FolderOpen aria-hidden className="size-5" />
                </span>
                <span className="grid min-w-0 flex-1">
                  <span className="font-semibold">
                    {t("studentDocumentsShared")}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("studentDocumentsSharedHint")}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                  {t("studentDocumentsCount", { count: shared.length })}
                </span>
              </h2>
              <ul className="grid gap-3 md:grid-cols-2">
                {shared.map((row) => card(row))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : (
        <MascotNotice
          variant="empty"
          density="compact"
          title={
            filtered ? t("m04LibraryNoMatch") : t("m04LibraryStudentEmpty")
          }
          description={
            filtered
              ? t("m04LibraryNoMatchHint")
              : t("m04LibraryStudentEmptyHint")
          }
        />
      )}
      {open ? (
        <FilePreview
          open
          onOpenChange={(value) => (value ? undefined : setOpen(null))}
          name={open.title}
          group={open.group === "LINK" ? null : open.group}
          src={open.kind === "FILE" && open.canPreview ? fileSrc(open) : null}
          embedUrl={
            open.externalUrl
              ? detectExternalProvider(open.externalUrl).embedUrl
              : undefined
          }
          downloadHref={
            open.kind === "LINK"
              ? open.externalUrl
              : open.allowDownload
                ? fileSrc(open, true)
                : null
          }
          description={open.description ?? undefined}
        />
      ) : null}
    </div>
  );
}

/** Trang Tài liệu của học viên: mọi lớp đang học (và lớp đã kết thúc được giữ). */
export function StudentDocumentsScreen() {
  const t = useTranslations();
  return (
    <>
      <PageHeader
        title={t("navMaterials")}
        description={t("m04LibraryStudentDescription")}
      />
      <MemberDocumentsList showClassFilter />
    </>
  );
}
