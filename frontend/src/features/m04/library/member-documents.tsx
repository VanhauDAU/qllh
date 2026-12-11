"use client";

import { useDeferredValue, useEffect, useId, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarClock,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  Library,
  RotateCcw,
  Search,
} from "lucide-react";
import { detectExternalProvider } from "@qllh/domain";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { PageHeader } from "@/features/portals/shared/page-header";
import { useQueryNavigate } from "@/features/portals/shared/query-link";
import { MascotNotice } from "@/features/mascot";
import { useErrorText } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { formatBytes, formatDate } from "@/lib/format";
import { FilePreview } from "../shared/file-preview";
import { LayoutToggle, useStoredLayout } from "./library-layout";
import {
  CardCover,
  FormatTile,
  useGroupLabel,
  youtubeCover,
} from "./library-parts";
import type { LibraryGroup } from "./types";

type Lesson = {
  id: string;
  code: string;
  title: string | null;
  startsAt: string;
};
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
  lessons: Lesson[];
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
type LessonGroup = {
  lesson: Lesson;
  className: string;
  items: MemberDocument[];
};

/** Mục trong menu: "" = tất cả, "chung" = không gắn buổi, còn lại là id buổi. */
const SHARED = "chung";
/** Tài liệu chia sẻ trong khoảng này được gắn nhãn "Mới". */
const NEW_MS = 3 * 24 * 60 * 60 * 1000;

const fileSrc = (row: MemberDocument, download = false) =>
  `/api/m04/me/shares/${encodeURIComponent(row.shareId)}/file?${new URLSearchParams(
    {
      membershipId: row.membershipId,
      ...(download ? { download: "1" } : {}),
    },
  )}`;

const kindOf = (row: MemberDocument): LibraryGroup | null =>
  row.kind === "LINK" ? "LINK" : row.group;

/** Liên kết không nhúng được thì mở thẻ mới thay vì hộp xem trước. */
const opensExternally = (row: MemberDocument) =>
  row.kind === "LINK" &&
  Boolean(row.externalUrl) &&
  !detectExternalProvider(row.externalUrl!).embedUrl;

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * Danh sách tài liệu của học viên (thiết kế 12.4): chỉ tài liệu được chia sẻ
 * cho lớp mình; xem trực tiếp, tải xuống khi giáo viên cho phép. Menu buổi
 * học (`?lessonId=`, dùng chung với huy hiệu ở tab Lịch học) chọn phạm vi;
 * mục "Tất cả" gợi ý buổi sắp tới và buổi vừa học. Không có thư mục, ghi chú
 * nội bộ hay lịch sử phiên bản.
 *
 * `fixedScope` (tab Chương trình): phạm vi do nơi nhúng chọn — "" là mọi tài
 * liệu của lớp, còn lại là id buổi. Khi đó không có menu buổi, tiêu đề và gợi ý
 * (tab Chương trình đã có cột buổi riêng).
 */
export function MemberDocumentsList({
  membershipId,
  showClassFilter,
  fixedScope,
}: {
  membershipId?: string;
  showClassFilter: boolean;
  fixedScope?: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const groupLabel = useGroupLabel();
  const navigate = useQueryNavigate();
  const searchParams = useSearchParams();
  const now = useNow();
  const ids = { q: useId(), class: useId(), nav: useId() };
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<string>("");
  const [classFilter, setClassFilter] = useState(membershipId ?? "");
  const query = useDeferredValue(q.trim());
  const params = new URLSearchParams();
  if (classFilter) params.set("membershipId", classFilter);
  if (query) params.set("q", query);
  const list = useApiQuery<MemberDocuments>(`/api/m04/me/documents?${params}`, {
    keepPrevious: true,
  });
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["documents"], () => list.refetch());
  const [open, setOpen] = useState<MemberDocument | null>(null);
  const [layout, setLayout] = useStoredLayout("qllh-student-docs-layout");
  const embedded = fixedScope !== undefined;
  const selected = fixedScope ?? searchParams.get("lessonId") ?? "";
  const data = list.data;

  const select = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set("lessonId", value);
    else next.delete("lessonId");
    setKind("");
    const search = next.toString();
    navigate(search ? `?${search}` : "?", { replace: true });
  };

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

  const items = data?.items ?? [];
  const showClass = (data?.classes.length ?? 0) > 1 && !membershipId;

  // Nhóm theo buổi (mới nhất trước); tài liệu không gắn buổi là "dùng chung".
  const byLesson = new Map<string, LessonGroup>();
  const shared: MemberDocument[] = [];
  for (const row of items) {
    if (!row.lessons.length) shared.push(row);
    for (const lesson of row.lessons) {
      const group = byLesson.get(lesson.id) ?? {
        lesson,
        className: row.className,
        items: [],
      };
      group.items.push(row);
      byLesson.set(lesson.id, group);
    }
  }
  const lessons = [...byLesson.values()].sort(
    (a, b) => Date.parse(b.lesson.startsAt) - Date.parse(a.lesson.startsAt),
  );
  const upcoming = lessons
    .filter((group) => Date.parse(group.lesson.startsAt) > now)
    .at(-1);
  const recent = lessons.find(
    (group) => Date.parse(group.lesson.startsAt) <= now,
  );
  const badgeOf = (group: LessonGroup) =>
    group === upcoming
      ? t("m04StudentDocsNext")
      : group === recent
        ? t("m04StudentDocsRecent")
        : null;

  const current =
    selected && selected !== SHARED ? byLesson.get(selected) : null;
  const scope =
    selected === SHARED
      ? shared
      : current
        ? current.items
        : selected
          ? []
          : [...items].sort(
              (a, b) => Date.parse(b.sharedAt) - Date.parse(a.sharedAt),
            );
  const kinds = new Map<string, number>();
  for (const row of scope) {
    const key = kindOf(row) ?? "";
    kinds.set(key, (kinds.get(key) ?? 0) + 1);
  }
  const visible = kind
    ? scope.filter((row) => (kindOf(row) ?? "") === kind)
    : scope;

  const date = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(new Date(value));
  const lessonName = (lesson: Lesson) =>
    lesson.title || t("m04StudentDocsLessonCode", { code: lesson.code });
  const longDate = (value: string) =>
    date(value, {
      weekday: "long",
      day: "numeric",
      month: "numeric",
      year: "numeric",
    });
  const kindLabel = (row: MemberDocument) =>
    row.kind === "LINK"
      ? t(`m04LinkProvider_${row.externalProvider ?? "OTHER"}`)
      : groupLabel(row.group);

  const openRow = (row: MemberDocument) => {
    if (opensExternally(row)) {
      window.open(row.externalUrl!, "_blank", "noopener,noreferrer");
      return;
    }
    setOpen(row);
  };

  // ---- Menu buổi học ----------------------------------------------------
  const navItem = ({
    value,
    icon,
    label,
    detail,
    count,
    badge,
  }: {
    value: string;
    icon: React.ReactNode;
    label: string;
    detail?: string;
    count: number;
    badge?: string | null;
  }) => {
    const active = selected === value;
    return (
      <li key={value || "all"} className="shrink-0 lg:shrink">
        <button
          type="button"
          aria-current={active ? "true" : undefined}
          aria-label={[
            label,
            detail,
            badge,
            t("studentDocumentsCount", { count }),
          ]
            .filter(Boolean)
            .join(", ")}
          onClick={() => select(value)}
          className={cn(
            "flex min-h-11 w-full items-center gap-2.5 rounded-full border px-3 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            "lg:min-h-12 lg:rounded-lg lg:border-transparent lg:px-2.5",
            active
              ? "border-primary/30 bg-primary/10 font-medium text-foreground"
              : "bg-card hover:bg-muted lg:bg-transparent",
          )}
        >
          {icon}
          <span className="grid min-w-0 flex-1">
            <span className="max-w-48 truncate lg:max-w-none">{label}</span>
            {detail ? (
              <span
                className={cn(
                  "hidden truncate text-xs font-normal lg:block",
                  active ? "text-primary/80" : "text-muted-foreground",
                )}
              >
                {detail}
              </span>
            ) : null}
          </span>
          {badge ? (
            <span className="hidden shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground lg:inline">
              {badge}
            </span>
          ) : null}
          <span
            className={cn(
              "shrink-0 rounded-full px-1.5 text-xs tabular-nums",
              active ? "text-primary" : "text-muted-foreground",
            )}
          >
            {count}
          </span>
        </button>
      </li>
    );
  };
  const dateTile = (value: string, active = false) => (
    <span
      aria-hidden
      className={cn(
        "hidden w-9 shrink-0 justify-items-center rounded-md border py-0.5 leading-none lg:grid",
        active ? "border-primary/30 bg-background" : "bg-background",
      )}
    >
      <span className="text-[9px] font-medium text-muted-foreground uppercase">
        {date(value, { weekday: "short" })}
      </span>
      <span className="text-sm font-semibold tabular-nums">
        {date(value, { day: "numeric" })}
      </span>
    </span>
  );
  const menu = (
    <nav
      aria-labelledby={ids.nav}
      className="min-w-0 lg:sticky lg:top-20 lg:rounded-2xl lg:border lg:bg-card lg:p-2 lg:shadow-xs"
    >
      <h2 id={ids.nav} className="sr-only">
        {t("m04StudentDocsNav")}
      </h2>
      <ul className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-col lg:gap-0.5 lg:overflow-visible lg:p-0">
        {navItem({
          value: "",
          icon: <Library aria-hidden className="size-4 shrink-0 lg:mx-2.5" />,
          label: t("m04StudentDocsAll"),
          count: items.length,
        })}
        {shared.length
          ? navItem({
              value: SHARED,
              icon: (
                <FolderOpen aria-hidden className="size-4 shrink-0 lg:mx-2.5" />
              ),
              label: t("studentDocumentsShared"),
              count: shared.length,
            })
          : null}
        {lessons.length ? (
          <li
            aria-hidden
            className="hidden px-2.5 pt-3 pb-1 text-xs font-medium text-muted-foreground lg:block"
          >
            {t("m04StudentDocsByLesson")}
          </li>
        ) : null}
        {lessons.map((group) =>
          navItem({
            value: group.lesson.id,
            icon: dateTile(group.lesson.startsAt, selected === group.lesson.id),
            label: lessonName(group.lesson),
            detail: [
              date(group.lesson.startsAt, { day: "numeric", month: "numeric" }),
              group.lesson.title ? group.lesson.code : null,
              showClass ? group.className : null,
            ]
              .filter(Boolean)
              .join(" · "),
            count: group.items.length,
            badge: badgeOf(group),
          }),
        )}
      </ul>
    </nav>
  );

  // ---- Một dòng tài liệu --------------------------------------------------
  const whereOf = (item: MemberDocument) =>
    !selected
      ? item.lessons.length
        ? item.lessons.map(lessonName).join(", ")
        : t("studentDocumentsShared")
      : null;
  const sizeOf = (item: MemberDocument) =>
    item.kind === "FILE" && item.bytes !== null
      ? formatBytes(item.bytes, locale)
      : null;
  const downloadLink = (item: MemberDocument, className: string) =>
    item.kind === "FILE" && item.allowDownload ? (
      <a
        href={fileSrc(item, true)}
        download
        aria-label={t("m04StudentDocsDownload", { name: item.title })}
        title={t("m04PreviewDownload")}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-lg" }),
          className,
        )}
      >
        <Download aria-hidden />
      </a>
    ) : null;

  // Cột của dạng Danh sách (khung từ @2xl): Tên · Loại · (Buổi học) · Ngày chia sẻ ·
  // Dung lượng · Xem. Cột Buổi học chỉ có ở mục "Tất cả" (ở mục một buổi thì
  // đã biết buổi). Điện thoại xếp dọc trong ô Tên.
  const withWhere = !selected;
  const cols = withWhere
    ? "@2xl:grid-cols-[minmax(10rem,1fr)_7rem_6.5rem_4.5rem_4.5rem] @3xl:grid-cols-[minmax(12rem,2fr)_7rem_minmax(0,1fr)_6.5rem_4.5rem_4.5rem]"
    : "@2xl:grid-cols-[minmax(10rem,1fr)_7rem_6.5rem_4.5rem_4.5rem]";
  const listHeader = (
    <div className="hidden items-center gap-1 border-b bg-muted/40 pr-2 text-xs font-medium text-muted-foreground @2xl:flex">
      <div className={cn("grid min-w-0 flex-1 gap-3 py-2 pl-4", cols)}>
        <span>{t("m04LibraryColumnName")}</span>
        <span>{t("m04StudentDocsColumnType")}</span>
        {withWhere ? (
          <span className="hidden @3xl:block">
            {t("m04StudentDocsColumnLesson")}
          </span>
        ) : null}
        <span>{t("m04StudentDocsColumnShared")}</span>
        <span>{t("m04LibraryColumnSize")}</span>
        <span>
          <span className="sr-only">{t("m04LibraryColumnActions")}</span>
        </span>
      </div>
      <span aria-hidden className="size-9 shrink-0" />
    </div>
  );

  const row = (item: MemberDocument) => {
    const external = opensExternally(item);
    const where = whereOf(item);
    // Dòng phụ trên điện thoại (các cột bị ẩn).
    const mobileMeta = [
      kindLabel(item),
      sizeOf(item),
      where,
      showClass && selected === SHARED ? item.className : null,
      t("m04LibraryStudentSharedOn", {
        date: formatDate(item.sharedAt, locale),
      }),
    ]
      .filter(Boolean)
      .join(" · ");
    const isNew = now - Date.parse(item.sharedAt) < NEW_MS;
    return (
      <li
        key={item.shareId}
        className="flex items-center gap-1 pr-2 transition-colors hover:bg-muted/50"
      >
        <button
          type="button"
          onClick={() => openRow(item)}
          className={cn(
            "group/row grid min-h-16 min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pl-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:pl-4",
            cols,
          )}
        >
          <span className="flex min-w-0 items-center gap-3">
            <FormatTile
              group={kindOf(item)}
              className="bg-muted text-muted-foreground"
            />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium group-hover/row:text-primary">
                  {item.title}
                </span>
                {isNew ? (
                  <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[11px] leading-none font-medium text-primary">
                    {t("m04StudentDocsNew")}
                  </span>
                ) : null}
              </span>
              <span className="truncate text-xs text-muted-foreground @2xl:hidden">
                {mobileMeta}
              </span>
              {item.description ? (
                <span className="line-clamp-1 text-xs text-muted-foreground">
                  {item.description}
                </span>
              ) : null}
              {item.expiresAt ? (
                <span className="truncate text-xs text-muted-foreground">
                  {t("m04StudentDocsUntil", {
                    date: formatDate(item.expiresAt, locale),
                  })}
                </span>
              ) : null}
            </span>
          </span>
          <span className="hidden truncate text-sm @2xl:block">
            {kindLabel(item)}
          </span>
          {withWhere ? (
            <span
              className="hidden truncate text-sm text-muted-foreground @3xl:block"
              title={where ?? undefined}
            >
              {where}
              {showClass ? (
                <span className="block truncate text-xs">{item.className}</span>
              ) : null}
            </span>
          ) : null}
          <span className="hidden text-sm text-muted-foreground tabular-nums @2xl:block">
            {formatDate(item.sharedAt, locale)}
          </span>
          <span className="hidden text-sm text-muted-foreground tabular-nums @2xl:block">
            {sizeOf(item) ?? "—"}
          </span>
          <span className="hidden w-fit items-center gap-1 justify-self-end rounded-md px-2 py-1 text-sm text-muted-foreground group-hover/row:bg-muted group-hover/row:text-foreground @2xl:inline-flex">
            {external ? (
              <ExternalLink aria-hidden className="size-4" />
            ) : (
              <Eye aria-hidden className="size-4" />
            )}
            <span className="sr-only @3xl:not-sr-only">
              {external ? t("m04StudentDocsOpen") : t("m04StudentDocsView")}
            </span>
          </span>
        </button>
        {downloadLink(
          item,
          "size-11 shrink-0 text-muted-foreground hover:text-foreground sm:size-9",
        ) ?? <span aria-hidden className="size-11 shrink-0 sm:size-9" />}
      </li>
    );
  };

  // ---- Một thẻ tài liệu (dạng Thẻ) ----------------------------------------
  const card = (item: MemberDocument) => {
    const youtube =
      item.kind === "LINK" ? youtubeCover(item.externalUrl) : null;
    // Ảnh hiện thẳng qua route tệp của chia sẻ (đã kiểm quyền học viên).
    const image =
      item.kind === "FILE" &&
      item.canPreview &&
      (item.group === "IMAGE" || item.group === "GIF")
        ? fileSrc(item)
        : null;
    const isNew = now - Date.parse(item.sharedAt) < NEW_MS;
    const where = whereOf(item);
    return (
      <li
        key={item.shareId}
        className="group/card relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow hover:shadow-md"
      >
        <button
          type="button"
          onClick={() => openRow(item)}
          className="flex flex-1 flex-col rounded-xl text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <span className="relative flex aspect-[4/3] items-center justify-center overflow-hidden border-b bg-muted/50">
            <CardCover
              cover={youtube ?? image}
              group={kindOf(item)}
              play={Boolean(youtube)}
            />
            {isNew ? (
              <span className="absolute top-2 left-2 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                {t("m04StudentDocsNew")}
              </span>
            ) : null}
          </span>
          <span className="grid min-w-0 gap-0.5 p-3">
            <span className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere] group-hover/card:text-primary">
              {item.title}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {[kindLabel(item), sizeOf(item)].filter(Boolean).join(" · ")}
            </span>
            {where ? (
              <span className="truncate text-xs text-muted-foreground">
                {where}
              </span>
            ) : null}
            {item.expiresAt ? (
              <span className="truncate text-xs text-muted-foreground">
                {t("m04StudentDocsUntil", {
                  date: formatDate(item.expiresAt, locale),
                })}
              </span>
            ) : null}
          </span>
        </button>
        {downloadLink(
          item,
          "absolute top-2 right-2 size-10 rounded-full bg-background/90 text-foreground shadow-xs hover:bg-background sm:size-9",
        )}
      </li>
    );
  };

  // ---- Gợi ý ở mục "Tất cả" ---------------------------------------------
  const suggestion = (
    group: LessonGroup,
    icon: React.ReactNode,
    title: string,
  ) => (
    <button
      key={title}
      type="button"
      onClick={() => select(group.lesson.id)}
      className="flex min-h-16 items-center gap-3 rounded-xl border bg-card p-3 text-left shadow-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-primary">
        {icon}
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="text-xs text-muted-foreground">{title}</span>
        <span className="truncate font-semibold">
          {lessonName(group.lesson)}
        </span>
        <span className="truncate text-xs text-muted-foreground first-letter:uppercase">
          {longDate(group.lesson.startsAt)} ·{" "}
          {t("studentDocumentsCount", { count: group.items.length })}
        </span>
      </span>
    </button>
  );
  const suggestions =
    !selected && !query && !embedded
      ? [
          upcoming
            ? suggestion(
                upcoming,
                <CalendarClock aria-hidden className="size-5" />,
                t("m04StudentDocsPrepare"),
              )
            : null,
          recent
            ? suggestion(
                recent,
                <RotateCcw aria-hidden className="size-5" />,
                t("m04StudentDocsReview"),
              )
            : null,
        ].filter(Boolean)
      : [];

  // ---- Tiêu đề vùng nội dung ---------------------------------------------
  const heading = embedded ? null : current ? (
    <div className="grid gap-0.5">
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
        {lessonName(current.lesson)}
        {badgeOf(current) ? (
          <span className="rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
            {badgeOf(current)}
          </span>
        ) : null}
      </h2>
      <p className="text-sm text-muted-foreground first-letter:uppercase">
        {[
          longDate(current.lesson.startsAt),
          current.lesson.title ? current.lesson.code : null,
          showClass ? current.className : null,
          t("studentDocumentsCount", { count: current.items.length }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  ) : (
    <div className="grid gap-0.5">
      <h2 className="text-lg font-semibold">
        {selected === SHARED
          ? t("studentDocumentsShared")
          : t("m04StudentDocsAll")}
      </h2>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {selected === SHARED
          ? `${t("studentDocumentsSharedHint")} · ${t("studentDocumentsCount", { count: shared.length })}`
          : t("studentDocumentsCount", { count: items.length })}
      </p>
    </div>
  );

  const kindChips =
    kinds.size > 1 ? (
      <div
        role="group"
        aria-label={t("m04StudentDocsKinds")}
        className="flex flex-wrap gap-1.5"
      >
        {[["", scope.length] as const, ...kinds.entries()].map(
          ([key, count]) => {
            const active = kind === key;
            return (
              <button
                key={key || "all"}
                type="button"
                aria-pressed={active}
                aria-label={`${
                  key
                    ? groupLabel(key as LibraryGroup)
                    : t("m04StudentDocsAllKinds")
                } (${count})`}
                onClick={() => setKind(key)}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active
                    ? "border-primary/30 bg-primary/10 text-foreground"
                    : "bg-card hover:bg-muted",
                )}
              >
                {key
                  ? groupLabel(key as LibraryGroup)
                  : t("m04StudentDocsAllKinds")}
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    active ? "opacity-80" : "text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          },
        )}
      </div>
    ) : null;

  const searching = Boolean(query);
  let content: React.ReactNode;
  if (!data)
    content = (
      <div className="grid gap-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    );
  else if (embedded && selected && !current && !searching)
    content = (
      <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
        {t("m04StudentDocsLessonEmpty")}
      </p>
    );
  else if (selected && !current && selected !== SHARED && !searching)
    content = (
      <MascotNotice
        variant="empty"
        density="compact"
        title={t("m04StudentDocsLessonEmpty")}
        description={t("m04StudentDocsLessonEmptyHint")}
        action={
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => select("")}
          >
            {t("m04StudentDocsAll")}
          </Button>
        }
      />
    );
  else if (embedded && !visible.length && !searching)
    content = (
      <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
        {t("m04LibraryStudentEmpty")}
      </p>
    );
  else if (!visible.length)
    content = (
      <MascotNotice
        variant="empty"
        density="compact"
        title={searching ? t("m04LibraryNoMatch") : t("m04LibraryStudentEmpty")}
        description={
          searching
            ? t("m04LibraryNoMatchHint")
            : t("m04LibraryStudentEmptyHint")
        }
      />
    );
  else
    content = (
      <div className="grid gap-4" aria-busy={list.isFetching}>
        {heading}
        {suggestions.length ? (
          <div className="grid gap-2 sm:grid-cols-2">{suggestions}</div>
        ) : null}
        {kindChips}
        {layout === "grid" ? (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
            {visible.map(card)}
          </ul>
        ) : (
          // Cột chia theo bề rộng khung (container query), không theo màn
          // hình: danh sách có thể nằm trong một cột hẹp (tab Chương trình).
          <div className="@container relative overflow-hidden rounded-xl border bg-card shadow-xs">
            {listHeader}
            <ul className="divide-y">{visible.map(row)}</ul>
          </div>
        )}
      </div>
    );

  const hasMenu =
    !embedded && Boolean(data && (lessons.length || shared.length));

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
      <div
        className={cn(
          "grid gap-4",
          hasMenu && "lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start",
        )}
      >
        {hasMenu ? menu : null}
        <div className="grid min-w-0 gap-4">
          {/* Nhúng trong tab Chương trình mà phạm vi rỗng: chỉ còn dòng báo trống. */}
          <div
            className={cn(
              "flex flex-wrap items-center gap-2",
              embedded && data && !scope.length && !query && "hidden",
            )}
          >
            <div className="relative min-w-48 flex-1">
              <label htmlFor={ids.q} className="sr-only">
                {t("m04LibrarySearch")}
              </label>
              <Search
                aria-hidden
                className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id={ids.q}
                type="search"
                className="min-h-11 bg-card pl-9 sm:min-h-10"
                placeholder={t("m04LibrarySearch")}
                value={q}
                maxLength={100}
                onChange={(event) => setQ(event.target.value)}
              />
            </div>
            {showClassFilter && (data?.classes.length ?? 0) > 1 ? (
              <>
                <label htmlFor={ids.class} className="sr-only">
                  {t("m04LibraryStudentClass")}
                </label>
                <NativeSelect
                  id={ids.class}
                  className="min-h-11 bg-card sm:min-h-10"
                  value={classFilter}
                  onChange={(event) => {
                    setClassFilter(event.target.value);
                    select("");
                  }}
                >
                  <NativeSelectOption value="">
                    {t("m04LibraryStudentAllClasses")}
                  </NativeSelectOption>
                  {data?.classes.map((item) => (
                    <NativeSelectOption
                      key={item.membershipId}
                      value={item.membershipId}
                    >
                      {item.className}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </>
            ) : null}
            <LayoutToggle value={layout} onChange={setLayout} />
          </div>
          {content}
        </div>
      </div>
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
