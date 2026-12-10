"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Copy,
  Eye,
  FolderInput,
  History,
  MoreHorizontal,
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
import { formatDate } from "@/lib/format";
import { useDocumentActions } from "./document-actions";
import {
  DocumentStatusBadge,
  FormatTile,
  documentHref,
  useVersionLine,
  useVersionPreview,
} from "./library-parts";
import type { DocumentRowView, FolderView } from "./types";

/**
 * Danh sách tài liệu (thiết kế 12.2): dòng có biểu tượng định dạng, tên, dòng
 * phụ "PDF · 2,4 MB · Phiên bản 3", số lớp đang dùng, ngày sửa, trạng thái và
 * menu "⋯". Chọn nhiều hiện thanh thao tác hàng loạt dính dưới.
 */
export function DocumentList({
  rows,
  folders,
  timeZone,
  readOnly,
}: {
  rows: DocumentRowView[];
  folders: FolderView[];
  timeZone: string;
  readOnly: boolean;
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

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set([...prev].filter((value) => visible.has(value)));
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="relative">
      <div className="hidden grid-cols-[2.5rem_minmax(0,1fr)_7rem_8.5rem_2.5rem] items-center gap-3 border-b px-4 py-2 text-xs font-medium text-muted-foreground md:grid">
        <input
          type="checkbox"
          aria-label={t("m04LibrarySelectAll")}
          className="size-4 accent-primary"
          disabled={readOnly}
          checked={allChecked}
          onChange={(event) =>
            setSelected(event.target.checked ? new Set(visible) : new Set())
          }
        />
        <span>{t("m04LibraryColumnName")}</span>
        <span>{t("m04LibraryColumnClasses")}</span>
        <span>{t("m04LibraryColumnUpdated")}</span>
        <span className="sr-only">{t("m04LibraryColumnActions")}</span>
      </div>
      <ul className="divide-y">
        {rows.map((row) => {
          const version = row.current ?? row.latest;
          const checked = selected.has(row.id);
          return (
            <li
              key={row.id}
              className={cn(
                "grid grid-cols-[1.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[2.5rem_minmax(0,1fr)_7rem_8.5rem_2.5rem]",
                checked && "bg-accent/50",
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
                    {versionLine(version)}
                    {row.tags.length
                      ? ` · ${row.tags.map((tag) => `#${tag}`).join(" ")}`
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
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t("m04LibraryDocumentActions", {
                    name: row.name,
                  })}
                  render={
                    <Button variant="ghost" size="icon" className="size-10" />
                  }
                >
                  <MoreHorizontal />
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
