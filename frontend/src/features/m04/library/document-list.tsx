"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  Folder,
  FolderInput,
  History,
  MoreVertical,
  Pencil,
  Share2,
  Star,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { formatBytes, formatDate } from "@/lib/format";
import { useDocumentActions } from "./document-actions";
import { FOLDER_DOT, FolderActionsMenu } from "./folder-tree";
import {
  DocumentStatusBadge,
  FormatTile,
  LIBRARY_BASE,
  documentHref,
  useVersionLine,
  useVersionPreview,
} from "./library-parts";
import type { DocumentRowView, FolderView } from "./types";

export type SortKey = "updated" | "name" | "created" | "bytes";
export type SortDir = "asc" | "desc";

/** Cột bấm được để sắp xếp: khóa đang dùng, chiều và link khi bấm từng cột. */
export type ListSort = {
  key: SortKey;
  dir: SortDir;
  hrefs: Record<"name" | "updated" | "bytes", string>;
};

const GRID =
  "grid grid-cols-[1.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-1 px-4 md:grid-cols-[1.5rem_minmax(0,1fr)_7rem_8.5rem_2.5rem] lg:grid-cols-[1.5rem_minmax(0,1fr)_7rem_8.5rem_6rem_2.5rem]";

/**
 * Danh sách kiểu Google Drive (thiết kế 12.2): thư mục và tài liệu cùng cấp
 * nằm chung một bảng, thư mục luôn ở trên. Cột Tên, Sửa lần cuối, Kích thước
 * bấm được để sắp xếp. Chọn nhiều tài liệu hiện thanh thao tác dính dưới.
 */
export function DocumentList({
  rows,
  folderRows = [],
  folders,
  timeZone,
  readOnly,
  sort,
  showLocation = false,
}: {
  rows: DocumentRowView[];
  /** Thư mục con hiện trước tài liệu (cùng cấp với tài liệu). */
  folderRows?: FolderView[];
  folders: FolderView[];
  timeZone: string;
  readOnly: boolean;
  sort?: ListSort;
  /** Ghi thư mục chứa tài liệu (khi tìm kiếm hoặc xem Yêu thích). */
  showLocation?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const versionLine = useVersionLine();
  const preview = useVersionPreview();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const actions = useDocumentActions({
    folders,
    onChanged: () => setSelected(new Set()),
  });
  const visible = new Set(rows.map((row) => row.id));
  const picked = rows.filter((row) => selected.has(row.id));
  const allChecked = rows.length > 0 && picked.length === rows.length;
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const childCount = new Map<string, number>();
  for (const folder of folders)
    if (folder.parentId)
      childCount.set(
        folder.parentId,
        (childCount.get(folder.parentId) ?? 0) + 1,
      );
  const location = (folderId: string) => {
    const folder = byId.get(folderId);
    if (!folder) return null;
    return t("m04LibraryInFolder", {
      name: folder.isRoot ? t("m04LibraryAll") : folder.name,
    });
  };

  const header = (key: "name" | "updated" | "bytes", label: string) => {
    if (!sort) return <span>{label}</span>;
    const active = sort.key === key;
    const Arrow = sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <Link
        href={sort.hrefs[key]}
        scroll={false}
        aria-label={t("m04LibrarySortBy", { column: label })}
        className={cn(
          "inline-flex w-fit items-center gap-1 rounded-md py-1 hover:text-foreground",
          active && "text-foreground",
        )}
      >
        {label}
        {active ? (
          <>
            <Arrow aria-hidden className="size-3.5" />
            <span className="sr-only">
              {t(`m04LibrarySortDir_${sort.dir}`)}
            </span>
          </>
        ) : null}
      </Link>
    );
  };

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set([...prev].filter((value) => visible.has(value)));
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="relative">
      <div
        className={cn(
          GRID,
          "hidden border-b py-2 text-xs font-medium text-muted-foreground md:grid",
        )}
      >
        <input
          type="checkbox"
          aria-label={t("m04LibrarySelectAll")}
          className="size-4 accent-primary"
          disabled={readOnly || !rows.length}
          checked={allChecked}
          onChange={(event) =>
            setSelected(event.target.checked ? new Set(visible) : new Set())
          }
        />
        {header("name", t("m04LibraryColumnName"))}
        <span>{t("m04LibraryColumnClasses")}</span>
        {header("updated", t("m04LibraryColumnUpdated"))}
        <span className="hidden lg:block">
          {header("bytes", t("m04LibraryColumnSize"))}
        </span>
        <span className="sr-only">{t("m04LibraryColumnActions")}</span>
      </div>
      <ul className="divide-y">
        {folderRows.map((folder) => {
          const href = `${LIBRARY_BASE}?folder=${encodeURIComponent(folder.id)}`;
          const subs = childCount.get(folder.id) ?? 0;
          const summary = [
            folder.documentCount
              ? t("m04LibraryFolderDocCount", { count: folder.documentCount })
              : null,
            subs ? t("m04LibraryFolderSubCount", { count: subs }) : null,
          ].filter(Boolean);
          return (
            <li
              key={folder.id}
              className={cn(GRID, "py-2.5 transition-colors hover:bg-muted/50")}
            >
              <span aria-hidden />
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"
                >
                  <Folder
                    className={cn(
                      "size-5",
                      FOLDER_DOT[folder.color ?? ""] ?? "text-muted-foreground",
                    )}
                  />
                </span>
                <div className="min-w-0">
                  <Link
                    href={href}
                    className="flex items-center gap-1.5 font-medium hover:underline"
                  >
                    <span className="truncate">{folder.name}</span>
                    {folder.favorite ? (
                      <Star
                        aria-label={t("m04LibraryFavorite")}
                        className="size-3.5 shrink-0 fill-amber-400 text-amber-400"
                      />
                    ) : null}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">
                    {[
                      summary.length
                        ? summary.join(" · ")
                        : t("m04LibraryFolderEmptyShort"),
                      showLocation && folder.parentId
                        ? location(folder.parentId)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    <span className="md:hidden">
                      {" · "}
                      {formatDate(folder.updatedAt, locale, timeZone)}
                    </span>
                  </p>
                </div>
              </div>
              <span className="hidden text-sm text-muted-foreground md:block">
                —
              </span>
              <span className="hidden text-sm text-muted-foreground md:block">
                {formatDate(folder.updatedAt, locale, timeZone)}
              </span>
              <span className="hidden text-sm text-muted-foreground lg:block">
                —
              </span>
              {readOnly ? (
                <span aria-hidden />
              ) : (
                <FolderActionsMenu
                  folders={folders}
                  folder={folder}
                  showOpen
                  trigger={
                    <Button variant="ghost" size="icon" className="size-10" />
                  }
                >
                  <MoreVertical />
                </FolderActionsMenu>
              )}
            </li>
          );
        })}
        {rows.map((row) => {
          const version = row.current ?? row.latest;
          const checked = selected.has(row.id);
          return (
            <li
              key={row.id}
              className={cn(
                GRID,
                "py-2.5 transition-colors",
                checked ? "bg-accent/50" : "hover:bg-muted/50",
              )}
            >
              <input
                type="checkbox"
                aria-label={t("m04LibrarySelect", { name: row.name })}
                className="size-4 accent-primary"
                disabled={readOnly}
                checked={checked}
                onChange={(event) => toggle(row.id, event.target.checked)}
              />
              <div className="flex min-w-0 items-center gap-3">
                <FormatTile
                  group={
                    version?.group ?? (row.kind === "LINK" ? "LINK" : null)
                  }
                />
                <div className="min-w-0">
                  <Link
                    href={documentHref(row.id)}
                    className="flex items-center gap-1.5 font-medium hover:underline"
                  >
                    <span className="truncate">{row.name}</span>
                    {row.status !== "READY" ? (
                      <span className="hidden md:inline-flex">
                        <DocumentStatusBadge status={row.status} />
                      </span>
                    ) : null}
                    {row.favorite ? (
                      <Star
                        aria-label={t("m04LibraryFavorite")}
                        className="size-3.5 shrink-0 fill-amber-400 text-amber-400"
                      />
                    ) : null}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">
                    <span className="lg:hidden">{versionLine(version)}</span>
                    <span className="hidden lg:inline">
                      {versionLine(version, { bytes: false })}
                    </span>
                    {row.tags.length
                      ? ` · ${row.tags.map((tag) => `#${tag}`).join(" ")}`
                      : ""}
                    {showLocation && location(row.folderId)
                      ? ` · ${location(row.folderId)}`
                      : ""}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground md:hidden">
                    {row.status !== "READY" ? (
                      <DocumentStatusBadge status={row.status} />
                    ) : null}
                    <span>
                      {row.sharedClassCount
                        ? t("m04LibrarySharedClasses", {
                            count: row.sharedClassCount,
                          })
                        : t("m04LibraryNotShared")}
                    </span>
                    <span>{formatDate(row.updatedAt, locale, timeZone)}</span>
                  </p>
                </div>
              </div>
              <span className="hidden text-sm md:block">
                {row.sharedClassCount ? (
                  t("m04LibrarySharedClasses", { count: row.sharedClassCount })
                ) : (
                  <span className="text-muted-foreground">
                    {t("m04LibraryNotShared")}
                  </span>
                )}
              </span>
              <span className="hidden text-sm text-muted-foreground md:block">
                {formatDate(row.updatedAt, locale, timeZone)}
              </span>
              <span className="hidden text-sm text-muted-foreground tabular-nums lg:block">
                {version?.bytes != null && version.group !== "LINK"
                  ? formatBytes(version.bytes, locale)
                  : "—"}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t("m04LibraryDocumentActions", {
                    name: row.name,
                  })}
                  render={
                    <Button variant="ghost" size="icon" className="size-10" />
                  }
                >
                  <MoreVertical />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    disabled={!row.current}
                    onClick={() =>
                      row.current && preview.open(row.name, row.current)
                    }
                  >
                    <Eye />
                    {t("m04LibraryPreview")}
                  </DropdownMenuItem>
                  {!readOnly ? (
                    <>
                      <DropdownMenuItem
                        disabled={!row.current}
                        onClick={() =>
                          actions.open.share({
                            kind: "documents",
                            items: [
                              {
                                id: row.id,
                                name: row.name,
                                versionId: row.current?.id ?? null,
                              },
                            ],
                          })
                        }
                      >
                        <Share2 />
                        {t("m04LibraryShare")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => actions.open.newVersion(row)}
                      >
                        <History />
                        {t("m04LibraryNewVersion")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => actions.open.rename(row)}
                      >
                        <Pencil />
                        {t("m04LibraryRename")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => actions.open.move([row])}
                      >
                        <FolderInput />
                        {t("m04LibraryMove")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!row.current}
                        onClick={() => void actions.open.copy(row)}
                      >
                        <Copy />
                        {t("m04LibraryCopy")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => actions.open.tag([row])}>
                        <Tag />
                        {t("m04LibraryAddTag")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() =>
                          actions.open.favorite([row], !row.favorite)
                        }
                      >
                        <Star />
                        {row.favorite
                          ? t("m04LibraryUnfavorite")
                          : t("m04LibraryFavorite")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => actions.open.trash([row])}
                      >
                        <Trash2 />
                        {t("m04LibraryMoveToTrash")}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>
      {picked.length ? (
        <div
          role="toolbar"
          aria-label={t("m04LibraryBulkBar")}
          className="sticky bottom-3 z-20 mx-3 mb-3 flex flex-wrap items-center gap-2 rounded-xl border bg-popover p-2 shadow-lg"
        >
          <span className="px-2 text-sm font-medium" aria-live="polite">
            {t("m04LibrarySelected", { count: picked.length })}
          </span>
          <Button
            size="sm"
            className="min-h-10"
            disabled={!picked.every((row) => row.current)}
            onClick={() =>
              actions.open.share({
                kind: "documents",
                items: picked.map((row) => ({
                  id: row.id,
                  name: row.name,
                  versionId: row.current?.id ?? null,
                })),
              })
            }
          >
            <Share2 aria-hidden />
            {t("m04LibraryShare")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="min-h-10"
            onClick={() => actions.open.move(picked)}
          >
            <FolderInput aria-hidden />
            {t("m04LibraryMove")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="min-h-10"
            onClick={() => actions.open.tag(picked)}
          >
            <Tag aria-hidden />
            {t("m04LibraryAddTag")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="min-h-10"
            onClick={() => actions.open.favorite(picked, true)}
          >
            <Star aria-hidden />
            {t("m04LibraryFavorite")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="min-h-10 text-destructive"
            onClick={() => actions.open.trash(picked)}
          >
            <Trash2 aria-hidden />
            {t("m04LibraryMoveToTrash")}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="ml-auto size-10"
            aria-label={t("m04LibraryClearSelection")}
            onClick={() => setSelected(new Set())}
          >
            <X />
          </Button>
        </div>
      ) : null}
      {actions.dialogs}
      {preview.dialog}
    </div>
  );
}
