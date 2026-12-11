"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FolderInput,
  History,
  LayoutGrid,
  Maximize2,
  MoreHorizontal,
  NotebookPen,
  RotateCcw,
  Settings,
  Share2,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { formatBytes, formatDate } from "@/lib/format";
import { useDocumentActions } from "./document-actions";
import { DocumentPreviewPanel } from "./document-preview-panel";
import { DocumentShares } from "./document-shares";
import { DocumentVersions } from "./document-versions";
import {
  DocumentStatusBadge,
  FormatTile,
  LIBRARY_BASE,
  teacherVersionSrc,
  useVersionLine,
  useVersionPreview,
} from "./library-parts";
import type {
  DocumentRowView,
  FolderView,
  ShareState,
  VersionView,
} from "./types";

export type DetailView = DocumentRowView & {
  path: Array<{ id: string; name: string; isRoot: boolean }>;
  versions: Array<VersionView & { isCurrent: boolean; trashed: boolean }>;
  usage: {
    shares: Array<{
      id: string;
      versionId: string;
      classId: string;
      classCode: string;
      className: string;
      classStatus: string;
      state: ShareState;
      title: string | null;
      description: string | null;
      allowDownload: boolean;
      startsAt: string;
      expiresAt: string | null;
      revokedAt: string | null;
      revokeReason: string | null;
      version: number;
    }>;
    lessons: Array<{
      id: string;
      lessonId: string;
      lessonCode: string;
      lessonTitle: string | null;
      lessonStartsAt: string;
      lessonStatus: string;
      classId: string;
      classCode: string;
      className: string;
      versionId: string;
      shareId: string | null;
      pending: boolean;
    }>;
    journals: Array<{
      journalId: string;
      journalCode: string;
      classId: string;
      className: string;
      lessonCode: string;
      versionId: string;
      where: "PUBLISHED" | "DRAFT";
    }>;
  };
  note: { body: string; version: number } | null;
  todos: Array<
    | { kind: "NOT_SHARED" }
    | {
        kind: "OUTDATED_SHARE";
        shareId: string;
        classId: string;
        className: string;
        versionNumber: number;
      }
    | {
        kind: "LATEST_FAILED";
        versionId: string;
        number: number;
        code: string | null;
      }
    | {
        kind: "PENDING_LESSON";
        lessonId: string;
        lessonCode: string;
        className: string;
      }
  >;
  trashedAt: string | null;
};

/**
 * Trang chi tiết tài liệu (thiết kế 12.2, mẫu trang chi tiết): đầu trang có
 * tên, mã, đường dẫn, trạng thái, thông tin nhanh và một nút chính; bốn tab
 * một mục đích (Tổng quan, Phiên bản, Chia sẻ và nơi dùng, Cài đặt).
 */
export function DocumentDetail({
  detail,
  folders,
  timeZone,
  readOnly,
}: {
  detail: DetailView;
  folders: FolderView[];
  timeZone: string;
  readOnly: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const tab = useSearchParams().get("tab") ?? undefined;
  const actions = useDocumentActions({
    folders,
    onChanged: () => router.refresh(),
  });
  const preview = useVersionPreview();
  const liveShares = detail.usage.shares.filter(
    (share) => share.state === "ACTIVE" || share.state === "SCHEDULED",
  );
  const visibleVersions = detail.versions.filter((version) => !version.trashed);
  const tabs = [
    { id: "tong-quan", label: t("m04LibraryTabOverview"), icon: LayoutGrid },
    {
      id: "phien-ban",
      label: t("m04LibraryTabVersions"),
      icon: History,
      badge: String(visibleVersions.length),
    },
    {
      id: "chia-se",
      label: t("m04LibraryTabShares"),
      icon: Share2,
      ...(liveShares.length ? { badge: String(liveShares.length) } : {}),
    },
    { id: "cai-dat", label: t("m04LibraryTabSettings"), icon: Settings },
  ];
  const active = pickTab(tabs, tab);
  const editable = !readOnly && !detail.trashedAt;
  const share = () =>
    actions.open.share({
      kind: "documents",
      items: [
        {
          id: detail.id,
          name: detail.name,
          versionId: detail.current?.id ?? null,
        },
      ],
      versions: visibleVersions,
    });

  async function restore() {
    const result = await apiRequest(`/api/m04/documents/${detail.id}/restore`, {
      body: {},
    });
    if (!result.ok) return void toast.error(errorText(result.code));
    toast.success(t("m04LibraryRestoreDone", { name: detail.name }));
    router.refresh();
  }

  return (
    <div>
      <BackButton
        fallbackHref={LIBRARY_BASE}
        fallbackLabel={t("m04LibraryTitle")}
      />
      {detail.trashedAt ? (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <Trash2 aria-hidden className="size-4" />
          <span className="flex-1">{t("m04LibraryInTrashBanner")}</span>
          {!readOnly ? (
            <Button
              variant="outline"
              size="sm"
              className="min-h-10"
              onClick={() => void restore()}
            >
              <RotateCcw aria-hidden />
              {t("m04LibraryRestore")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <Hero
        detail={detail}
        timeZone={timeZone}
        liveShares={liveShares.length}
        primary={
          detail.trashedAt ? null : detail.status === "ERROR" &&
            !detail.current ? (
            <Button
              className="min-h-11"
              disabled={readOnly}
              onClick={() => actions.open.newVersion(detail)}
            >
              <Upload aria-hidden />
              {t("m04LibraryUploadAgain")}
            </Button>
          ) : (
            <Button
              className="min-h-11"
              disabled={!editable || !detail.current}
              onClick={share}
            >
              <Share2 aria-hidden />
              {t("m04LibraryShareToClass")}
            </Button>
          )
        }
        menu={
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("m04LibraryMoreActions")}
              render={
                <Button variant="outline" size="icon" className="size-11" />
              }
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                disabled={!detail.current}
                onClick={() =>
                  detail.current && preview.open(detail.name, detail.current)
                }
              >
                <Maximize2 />
                {t("m04LibraryPreviewFullscreen")}
              </DropdownMenuItem>
              {detail.current && detail.kind === "FILE" ? (
                <DropdownMenuItem
                  render={
                    <a href={teacherVersionSrc(detail.current.id, true)} />
                  }
                >
                  <Download />
                  {t("m04PreviewDownload")}
                </DropdownMenuItem>
              ) : null}
              {editable ? (
                <>
                  <DropdownMenuItem
                    onClick={() => actions.open.newVersion(detail)}
                  >
                    <Upload />
                    {t("m04LibraryNewVersion")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => actions.open.move([detail])}>
                    <FolderInput />
                    {t("m04LibraryMove")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!detail.current}
                    onClick={() => void actions.open.copy(detail)}
                  >
                    <Copy />
                    {t("m04LibraryCopy")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() =>
                      actions.open.favorite([detail], !detail.favorite)
                    }
                  >
                    <Star />
                    {detail.favorite
                      ? t("m04LibraryUnfavorite")
                      : t("m04LibraryFavorite")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => actions.open.trash([detail])}
                  >
                    <Trash2 />
                    {t("m04LibraryMoveToTrash")}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />
      <SectionTabs
        tabs={tabs}
        active={active}
        label={t("m04LibraryDocument")}
        variant="pills"
        shallow
      />
      {active === "tong-quan" ? (
        <Overview
          detail={detail}
          timeZone={timeZone}
          editable={editable}
          onShare={share}
          onUpload={() => actions.open.newVersion(detail)}
          onPreview={() =>
            detail.current && preview.open(detail.name, detail.current)
          }
        />
      ) : active === "phien-ban" ? (
        <DocumentVersions
          detail={detail}
          timeZone={timeZone}
          readOnly={!editable}
          onPreview={(version) => preview.open(detail.name, version)}
          onNewVersion={() => actions.open.newVersion(detail)}
        />
      ) : active === "chia-se" ? (
        <DocumentShares
          detail={detail}
          timeZone={timeZone}
          readOnly={readOnly}
          onShare={share}
        />
      ) : (
        <SettingsTab
          detail={detail}
          editable={editable}
          onTrash={() => actions.open.trash([detail])}
        />
      )}
      {actions.dialogs}
      {preview.dialog}
    </div>
  );
}

function Hero({
  detail,
  timeZone,
  liveShares,
  primary,
  menu,
}: {
  detail: DetailView;
  timeZone: string;
  liveShares: number;
  primary: React.ReactNode;
  menu: React.ReactNode;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const versionLine = useVersionLine();
  const version = detail.current ?? detail.latest;
  const facts = [
    {
      label: t("m04LibraryFactVersion"),
      value: detail.current ? String(detail.current.number) : "—",
    },
    {
      label: t("m04LibraryFactSize"),
      value:
        version?.bytes != null && version.group !== "LINK"
          ? formatBytes(version.bytes, locale)
          : "—",
    },
    { label: t("m04LibraryFactClasses"), value: String(liveShares) },
    {
      label: t("m04LibraryFactUpdated"),
      value: formatDate(detail.updatedAt, locale, timeZone),
    },
  ];
  return (
    <section className="mb-6 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs">
      <div className="flex flex-col gap-4 bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <FormatTile
            group={version?.group ?? (detail.kind === "LINK" ? "LINK" : null)}
            className="size-14 rounded-xl bg-primary text-primary-foreground [&_svg]:size-7"
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <nav
              aria-label={t("m04LibraryBreadcrumb")}
              className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
            >
              {detail.path.map((folder, index) => (
                <span key={folder.id} className="flex items-center gap-1">
                  {index ? (
                    <ChevronRight aria-hidden className="size-3" />
                  ) : null}
                  <Link
                    href={
                      folder.isRoot
                        ? LIBRARY_BASE
                        : `${LIBRARY_BASE}?folder=${encodeURIComponent(folder.id)}`
                    }
                    className="hover:text-foreground hover:underline"
                  >
                    {folder.isRoot ? t("m04LibraryAll") : folder.name}
                  </Link>
                </span>
              ))}
            </nav>
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight break-words">
              {detail.name}
              {detail.favorite ? (
                <Star
                  aria-label={t("m04LibraryFavorite")}
                  className="size-5 fill-amber-400 text-amber-400"
                />
              ) : null}
            </h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="font-mono">{detail.code}</span>
              <span>{versionLine(version, { number: false })}</span>
              <DocumentStatusBadge
                status={detail.trashedAt ? "TRASHED" : detail.status}
              />
            </p>
            {detail.tags.length ? (
              <div className="flex flex-wrap gap-1 pt-1">
                {detail.tags.map((tag) => (
                  <Badge
                    key={tag}
                    variant="outline"
                    className="bg-background font-normal"
                  >
                    #{tag}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex gap-2">
            {primary}
            {menu}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {facts.map((fact) => (
            <div
              key={fact.label}
              className="rounded-xl bg-background/80 px-3 py-2 ring-1 ring-foreground/5"
            >
              <dt className="text-xs text-muted-foreground">{fact.label}</dt>
              <dd className="truncate text-sm font-semibold tabular-nums">
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Overview({
  detail,
  timeZone,
  editable,
  onShare,
  onUpload,
  onPreview,
}: {
  detail: DetailView;
  timeZone: string;
  editable: boolean;
  onShare: () => void;
  onUpload: () => void;
  onPreview: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const tabHref = (id: string) => `?tab=${id}`;
  const todo = (item: DetailView["todos"][number], index: number) => {
    switch (item.kind) {
      case "NOT_SHARED":
        return (
          <TodoRow
            key={index}
            icon={Share2}
            text={t("m04LibraryTodoNotShared")}
          >
            {editable ? (
              <Button size="sm" className="min-h-10" onClick={onShare}>
                {t("m04LibraryShareToClass")}
              </Button>
            ) : null}
          </TodoRow>
        );
      case "OUTDATED_SHARE":
        return (
          <TodoRow
            key={index}
            icon={ArrowRightLeft}
            text={t("m04LibraryTodoOutdated", {
              name: item.className,
              number: item.versionNumber,
            })}
          >
            <Link
              href={tabHref("chia-se")}
              className="text-sm font-medium text-primary hover:underline"
            >
              {t("m04LibraryShareSwitch")}
            </Link>
          </TodoRow>
        );
      case "LATEST_FAILED":
        return (
          <TodoRow
            key={index}
            icon={AlertTriangle}
            tone="error"
            text={t("m04LibraryTodoFailed", {
              number: item.number,
              reason: errorText(item.code ?? "PROCESSING_FAILED"),
            })}
          >
            {editable ? (
              <Button
                size="sm"
                variant="outline"
                className="min-h-10"
                onClick={onUpload}
              >
                {t("m04LibraryUploadAgain")}
              </Button>
            ) : null}
          </TodoRow>
        );
      case "PENDING_LESSON":
        return (
          <TodoRow
            key={index}
            icon={CalendarClock}
            text={t("m04LibraryTodoPendingLesson", {
              code: item.lessonCode,
              name: item.className,
            })}
          />
        );
    }
  };
  const where = detail.path.at(-1);
  const info = [
    { label: t("m04LibraryInfoCode"), value: detail.code, mono: true },
    {
      label: t("m04LibraryInfoFolder"),
      value: where ? (where.isRoot ? t("m04LibraryAll") : where.name) : "—",
    },
    {
      label: t("m04LibraryInfoCreated"),
      value: formatDate(detail.createdAt, locale, timeZone),
    },
  ];
  return (
    // Xem trước chiếm ~70% chiều ngang, cột phải là việc cần làm và thông tin.
    <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
      <DocumentPreviewPanel
        item={detail}
        version={detail.current}
        onFullscreen={onPreview}
      />
      <div className="grid min-w-0 content-start gap-4">
        <DataPanel title={t("m04LibraryNextSteps")}>
          {detail.todos.length ? (
            <ul className="divide-y">{detail.todos.map(todo)}</ul>
          ) : (
            <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground">
              <CheckCircle2 aria-hidden className="size-4 text-primary" />
              {t("m04LibraryAllDone")}
            </p>
          )}
        </DataPanel>
        <DataPanel title={t("m04LibraryInfoTitle")}>
          <div className="grid gap-3 p-4">
            {detail.description ? (
              <p className="text-sm whitespace-pre-line">
                {detail.description}
              </p>
            ) : null}
            <dl className="grid gap-2 text-sm">
              {info.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-3"
                >
                  <dt className="shrink-0 text-muted-foreground">
                    {row.label}
                  </dt>
                  <dd
                    className={cn(
                      "min-w-0 truncate text-right",
                      row.mono && "font-mono text-xs",
                    )}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </DataPanel>
        <NoteCard detail={detail} editable={editable} />
      </div>
    </div>
  );
}

function TodoRow({
  icon: Icon,
  text,
  tone,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  tone?: "error";
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span
        aria-hidden
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          tone === "error"
            ? "bg-destructive/10 text-destructive"
            : "bg-primary/10 text-primary",
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 text-sm">{text}</span>
      {children}
    </li>
  );
}

/** Ghi chú riêng của giáo viên (không bao giờ hiện cho học viên). */
function NoteCard({
  detail,
  editable,
}: {
  detail: DetailView;
  editable: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const id = useId();
  const [body, setBody] = useState(detail.note?.body ?? "");
  const [pending, setPending] = useState(false);
  const dirty = body !== (detail.note?.body ?? "");
  async function save() {
    setPending(true);
    const result = await apiRequest(`/api/m04/documents/${detail.id}/note`, {
      method: "PUT",
      body: { body },
    });
    setPending(false);
    if (!result.ok) return void toast.error(errorText(result.code));
    toast.success(t("m04LibraryNoteSaved"));
    router.refresh();
  }
  return (
    <DataPanel
      title={
        <span className="flex items-center gap-2">
          <NotebookPen aria-hidden className="size-4 text-primary" />
          {t("m04LibraryPrivateNote")}
        </span>
      }
      description={t("m04LibraryPrivateNoteHint")}
    >
      <div className="grid gap-3 p-4">
        <label htmlFor={id} className="sr-only">
          {t("m04LibraryPrivateNote")}
        </label>
        <Textarea
          id={id}
          rows={4}
          maxLength={5000}
          value={body}
          disabled={!editable}
          placeholder={t("m04LibraryPrivateNotePlaceholder")}
          onChange={(event) => setBody(event.target.value)}
        />
        {editable ? (
          <div className="flex justify-end">
            <Button
              className="min-h-10"
              disabled={!dirty || pending}
              onClick={() => void save()}
            >
              {pending ? t("formSaving") : t("m04LibrarySaveNote")}
            </Button>
          </div>
        ) : null}
      </div>
    </DataPanel>
  );
}

const SECTIONS = ["thong-tin", "xoa"] as const;

/** Tab Cài đặt: menu mục bên trái có nền, chỉ hiện mục đang chọn (`?muc=`). */
function SettingsTab({
  detail,
  editable,
  onTrash,
}: {
  detail: DetailView;
  editable: boolean;
  onTrash: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const params = useSearchParams();
  const section = (SECTIONS as readonly string[]).includes(
    params.get("muc") ?? "",
  )
    ? (params.get("muc") as (typeof SECTIONS)[number])
    : "thong-tin";
  const ids = { name: useId(), description: useId(), tags: useId() };
  const initial = {
    name: detail.name,
    description: detail.description ?? "",
    tags: detail.tags.join(", "),
  };
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  async function save() {
    setPending(true);
    const result = await apiRequest(`/api/m04/documents/${detail.id}`, {
      method: "PATCH",
      body: {
        expectedVersion: detail.version,
        name: values.name,
        description: values.description || null,
        tags: values.tags
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      },
    });
    setPending(false);
    if (!result.ok) return void toast.error(errorText(result.code));
    toast.success(t("m04LibrarySettingsSaved"));
    router.refresh();
  }

  const link = (id: (typeof SECTIONS)[number], label: string) => (
    <Link
      href={`?tab=cai-dat&muc=${id}`}
      scroll={false}
      aria-current={section === id ? "page" : undefined}
      className={cn(
        "flex min-h-10 items-center rounded-lg px-3 text-sm",
        section === id
          ? "bg-primary text-primary-foreground font-medium"
          : "hover:bg-muted",
      )}
    >
      {label}
    </Link>
  );

  return (
    <div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
      <nav
        aria-label={t("m04LibraryTabSettings")}
        className="grid content-start gap-1 rounded-xl border bg-muted/40 p-2"
      >
        {link("thong-tin", t("m04LibrarySettingsInfo"))}
        {link("xoa", t("m04LibrarySettingsDelete"))}
      </nav>
      {section === "thong-tin" ? (
        <DataPanel title={t("m04LibrarySettingsInfo")}>
          <form
            className="grid gap-4 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <Field>
              <FieldLabel htmlFor={ids.name}>
                {t("m04LibraryDocumentName")}
              </FieldLabel>
              <Input
                id={ids.name}
                required
                maxLength={200}
                disabled={!editable}
                value={values.name}
                onChange={(event) =>
                  setValues({ ...values, name: event.target.value })
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.description}>
                {t("m04LibraryDescription")}
              </FieldLabel>
              <Textarea
                id={ids.description}
                rows={3}
                maxLength={1000}
                disabled={!editable}
                value={values.description}
                onChange={(event) =>
                  setValues({ ...values, description: event.target.value })
                }
              />
              <FieldDescription>
                {t("m04LibraryDescriptionHint")}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.tags}>{t("m04LibraryTags")}</FieldLabel>
              <Input
                id={ids.tags}
                disabled={!editable}
                value={values.tags}
                onChange={(event) =>
                  setValues({ ...values, tags: event.target.value })
                }
              />
              <FieldDescription>{t("m04LibraryTagsHint")}</FieldDescription>
            </Field>
            {dirty && editable ? (
              <div className="sticky bottom-3 flex items-center justify-end gap-2 rounded-xl border bg-popover p-2 shadow-lg">
                <span className="mr-auto px-2 text-sm text-muted-foreground">
                  {t("m04LibraryUnsaved")}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-10"
                  onClick={() => setValues(initial)}
                >
                  {t("actionCancel")}
                </Button>
                <Button type="submit" className="min-h-10" disabled={pending}>
                  {pending ? t("formSaving") : t("m04LibrarySaveChanges")}
                </Button>
              </div>
            ) : null}
          </form>
        </DataPanel>
      ) : (
        <DataPanel
          title={t("m04LibrarySettingsDelete")}
          description={t("m04LibrarySettingsDeleteHint")}
        >
          <div className="p-4">
            <Button
              variant="destructive"
              className="min-h-11"
              disabled={!editable}
              onClick={onTrash}
            >
              <Trash2 aria-hidden />
              {t("m04LibraryMoveToTrash")}
            </Button>
          </div>
        </DataPanel>
      )}
    </div>
  );
}
