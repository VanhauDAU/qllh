"use client";

import { useDeferredValue, useId, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, Folder, Search } from "lucide-react";
import { formatGroups, type FormatGroup } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { useApiQuery } from "@/lib/api-query";
import { formatDate } from "@/lib/format";
import { FOLDER_DOT } from "./folder-tree";
import {
  FormatTile,
  LIBRARY_BASE,
  useGroupLabel,
  useVersionLine,
} from "./library-parts";
import type { DocumentRowView, FolderView, LibraryGroup } from "./types";

/** Một phiên bản tài liệu được chọn từ kho. */
export type PickedVersion = {
  documentId: string;
  versionId: string;
  name: string;
  /** `LINK` chỉ có khi bật `includeLinks`. */
  group: LibraryGroup;
  bytes: number | null;
};

export type DocumentPickerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  multiple: boolean;
  /** Chỉ cho chọn các nhóm định dạng này (ví dụ `["AUDIO"]` cho audio từ vựng). */
  accept?: FormatGroup[];
  /** Cho chọn cả liên kết ngoài (YouTube, Drive…) — nơi chia sẻ cho lớp nhận liên kết. */
  includeLinks?: boolean;
  onPick: (versions: PickedVersion[]) => void;
};

/**
 * Hộp thoại chọn tài liệu từ kho (tab Tài liệu lớp, đính kèm nhật ký, audio
 * từ vựng, tài liệu buổi): duyệt theo thư mục như trang Kho (đường dẫn, thư
 * mục con), tìm hoặc lọc định dạng thì xét cả kho; chọn phiên bản hiện tại
 * của tài liệu đã sẵn sàng, đếm số đã chọn ở chân hộp thoại. Liên kết ngoài
 * chỉ chọn được khi bật `includeLinks`.
 */
export function DocumentPicker(props: DocumentPickerProps) {
  const t = useTranslations();
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[90dvh] flex-col gap-4 p-5 sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{t("m04PickerTitle")}</DialogTitle>
          <DialogDescription>
            {props.multiple
              ? t("m04LibraryPickerHintMany")
              : t("m04LibraryPickerHintOne")}
          </DialogDescription>
        </DialogHeader>
        {props.open ? <PickerBody {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type FolderTree = { rootId: string | null; folders: FolderView[] };

function PickerBody({
  multiple,
  accept,
  includeLinks = false,
  onPick,
  onOpenChange,
}: DocumentPickerProps) {
  const t = useTranslations();
  const locale = useLocale();
  const versionLine = useVersionLine();
  const groupLabel = useGroupLabel();
  const searchId = useId();
  const formatId = useId();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim());
  /** Định dạng lọc (chỉ khi không bị `accept` khóa về một nhóm). */
  const [format, setFormat] = useState<string>("");
  /** Thư mục đang xem; `null` = thư mục gốc. */
  const [folderId, setFolderId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Map<string, PickedVersion>>(new Map());

  const tree = useApiQuery<FolderTree>("/api/m04/folders");
  const folders = tree.data?.folders ?? [];
  const rootId =
    tree.data?.rootId ?? folders.find((folder) => folder.isRoot)?.id ?? null;
  const currentId = folderId ?? rootId;
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: FolderView[] = [];
  for (
    let node = currentId ? byId.get(currentId) : undefined;
    node && !node.isRoot;
    node = node.parentId ? byId.get(node.parentId) : undefined
  )
    path.unshift(node);
  const children = folders
    .filter((folder) => !folder.isRoot && folder.parentId === currentId)
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  const locked = accept?.length === 1 ? accept[0]! : "";
  const formatValue = locked || format;
  /** Tìm hoặc lọc định dạng thì xét cả kho; không thì duyệt thư mục đang mở. */
  const browsing = !query && !format;
  const params = new URLSearchParams({ limit: "100", sort: "updated" });
  if (query) params.set("q", query);
  if (formatValue) params.set("format", formatValue);
  if (browsing && currentId) params.set("folderId", currentId);
  else params.set("all", "true");
  const list = useApiQuery<{ items: DocumentRowView[] }>(
    browsing && !tree.data ? null : `/api/m04/documents?${params}`,
    { keepPrevious: true },
  );
  const rows = (list.data?.items ?? []).filter(
    (row) => row.kind === "FILE" || (includeLinks && row.kind === "LINK"),
  );

  const toPicked = (row: DocumentRowView): PickedVersion | null =>
    row.current &&
    row.current.group &&
    (includeLinks || row.current.group !== "LINK")
      ? {
          documentId: row.id,
          versionId: row.current.id,
          name: row.name,
          group: row.current.group,
          bytes: row.current.bytes,
        }
      : null;
  const allowedOf = (row: DocumentRowView) => {
    const value = toPicked(row);
    return value !== null &&
      (!accept || (value.group !== "LINK" && accept.includes(value.group)))
      ? value
      : null;
  };
  const selectable = rows
    .map((row) => [row, allowedOf(row)] as const)
    .filter((entry): entry is [DocumentRowView, PickedVersion] =>
      Boolean(entry[1]),
    );
  const allPicked =
    selectable.length > 0 && selectable.every(([row]) => picked.has(row.id));

  const choose = (row: DocumentRowView) => {
    const value = allowedOf(row);
    if (!value) return;
    if (!multiple) {
      onPick([value]);
      onOpenChange(false);
      return;
    }
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(row.id)) next.delete(row.id);
      else next.set(row.id, value);
      return next;
    });
  };
  const toggleAll = () =>
    setPicked((prev) => {
      const next = new Map(prev);
      for (const [row, value] of selectable)
        if (allPicked) next.delete(row.id);
        else next.set(row.id, value);
      return next;
    });
  const open = (id: string | null) => {
    setFolderId(id);
    setQ("");
    setFormat("");
  };

  const formatOptions = [
    ...formatGroups.filter((group) => !accept || accept.includes(group)),
    ...(includeLinks && !accept ? (["LINK"] as const) : []),
  ];
  const folderName = (id: string) => {
    const folder = byId.get(id);
    return !folder || folder.isRoot ? t("m04LibraryAll") : folder.name;
  };
  const sectionLabel = "px-1 pb-1.5 text-xs font-medium text-muted-foreground";

  return (
    <>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="relative">
          <label htmlFor={searchId} className="sr-only">
            {t("m04LibrarySearch")}
          </label>
          <Search
            aria-hidden
            className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={searchId}
            type="search"
            className="min-h-11 pl-9"
            placeholder={t("m04LibraryPickerSearch")}
            value={q}
            maxLength={100}
            autoFocus
            onChange={(event) => setQ(event.target.value)}
          />
        </div>
        {locked ? null : (
          <>
            <label htmlFor={formatId} className="sr-only">
              {t("m04LibraryFormat")}
            </label>
            <NativeSelect
              id={formatId}
              className="min-h-11"
              value={format}
              onChange={(event) => setFormat(event.target.value)}
            >
              <NativeSelectOption value="">
                {t("m04LibraryPickerAllFormats")}
              </NativeSelectOption>
              {formatOptions.map((group) => (
                <NativeSelectOption key={group} value={group}>
                  {groupLabel(group)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </>
        )}
      </div>

      {browsing ? (
        <nav
          aria-label={t("m04LibraryPickerLocation")}
          className="-mt-1 flex min-w-0 flex-wrap items-center gap-0.5 text-sm"
        >
          {[null, ...path.map((folder) => folder.id)].map((id, index, all) => {
            const last = index === all.length - 1;
            return (
              <span key={id ?? "root"} className="flex min-w-0 items-center">
                {index > 0 ? (
                  <ChevronRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                ) : null}
                {last ? (
                  <span
                    aria-current="location"
                    className="truncate px-1.5 py-1 font-semibold"
                  >
                    {id ? folderName(id) : t("m04LibraryAll")}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => open(id)}
                    className="truncate rounded-md px-1.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {id ? folderName(id) : t("m04LibraryAll")}
                  </button>
                )}
              </span>
            );
          })}
        </nav>
      ) : (
        <p
          className="-mt-1 px-1 text-sm text-muted-foreground"
          aria-live="polite"
        >
          {t("m04LibraryPickerWholeLibrary")}
        </p>
      )}

      <div className="-mx-1 grid min-h-56 flex-1 content-start gap-4 overflow-y-auto px-1">
        {browsing && children.length ? (
          <section>
            <h3 className={sectionLabel}>{t("m04LibraryFolders")}</h3>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {children.map((folder) => (
                <li key={folder.id}>
                  <button
                    type="button"
                    onClick={() => open(folder.id)}
                    className="flex min-h-12 w-full items-center gap-3 rounded-lg border bg-card px-3 py-2 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Folder
                      aria-hidden
                      className={cn(
                        "size-5 shrink-0",
                        FOLDER_DOT[folder.color ?? ""] ??
                          "text-muted-foreground",
                      )}
                      fill="currentColor"
                      fillOpacity={0.2}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {folder.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {t("studentDocumentsCount", {
                          count: folder.documentCount,
                        })}
                      </span>
                    </span>
                    <ChevronRight
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section>
          <div className="flex min-h-8 items-center justify-between gap-2 pb-1.5">
            <h3 className={cn(sectionLabel, "pb-0")}>
              {t("m04LibraryDocument")}
              {list.data ? ` (${rows.length})` : ""}
            </h3>
            {multiple && selectable.length > 1 ? (
              <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={allPicked}
                  onChange={toggleAll}
                />
                {t("m04LibraryPickerSelectAll")}
              </label>
            ) : null}
          </div>
          {!list.data ? (
            <div className="grid gap-1.5">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : rows.length ? (
            <ul
              className="divide-y overflow-hidden rounded-lg border bg-card"
              aria-busy={list.isFetching}
            >
              {rows.map((row) => {
                const allowed = Boolean(allowedOf(row));
                const selected = picked.has(row.id);
                const where = browsing ? null : folderName(row.folderId);
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      disabled={!allowed}
                      aria-pressed={multiple ? selected : undefined}
                      onClick={() => choose(row)}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:bg-muted",
                        selected ? "bg-primary/10" : "hover:bg-muted/60",
                        !allowed && "cursor-not-allowed opacity-50",
                      )}
                    >
                      {multiple ? (
                        <input
                          type="checkbox"
                          tabIndex={-1}
                          aria-hidden
                          readOnly
                          disabled={!allowed}
                          checked={selected}
                          className="size-4 shrink-0 accent-primary"
                        />
                      ) : null}
                      <FormatTile
                        group={row.current?.group ?? null}
                        className="size-9"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {row.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {allowed
                            ? [versionLine(row.current), where]
                                .filter(Boolean)
                                .join(" · ")
                            : t("m04LibraryPickerNotReady")}
                        </span>
                      </span>
                      <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block">
                        {formatDate(row.updatedAt, locale)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="grid justify-items-center gap-2 rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">
              <p>
                {query || format
                  ? t("m04LibraryNoMatch")
                  : browsing && folderId
                    ? t("m04LibraryPickerFolderEmpty")
                    : t("m04LibraryPickerEmpty")}
              </p>
              {!query && !format && !folderId ? (
                <Link
                  href={LIBRARY_BASE}
                  className="font-medium text-primary hover:underline"
                >
                  {t("m04LibraryPickerOpenLibrary")}
                </Link>
              ) : null}
            </div>
          )}
        </section>
      </div>

      <DialogFooter className="-mx-5 -mb-5 items-center px-5 sm:justify-between">
        {multiple ? (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {picked.size ? (
              <>
                <span className="font-medium text-foreground">
                  {t("m04LibraryPickerSelected", { count: picked.size })}
                </span>
                {" · "}
                <button
                  type="button"
                  className="text-primary hover:underline"
                  onClick={() => setPicked(new Map())}
                >
                  {t("m04LibraryPickerClear")}
                </button>
              </>
            ) : (
              t("m04LibraryPickerNone")
            )}
          </p>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <DialogClose
            render={
              <Button type="button" variant="outline" className="min-h-11" />
            }
          >
            {t("actionCancel")}
          </DialogClose>
          {multiple ? (
            <Button
              className="min-h-11"
              disabled={!picked.size}
              onClick={() => {
                onPick([...picked.values()]);
                onOpenChange(false);
              }}
            >
              {t("m04LibraryPickerSubmit", { count: picked.size })}
            </Button>
          ) : null}
        </div>
      </DialogFooter>
    </>
  );
}
