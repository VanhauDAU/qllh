"use client";

import { useDeferredValue, useId, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import type { FormatGroup } from "@qllh/domain";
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
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { useApiQuery } from "@/lib/api-query";
import { FormatTile, LIBRARY_BASE, useVersionLine } from "./library-parts";
import type { DocumentRowView, LibraryGroup } from "./types";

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
 * từ vựng): tìm theo tên, chỉ hiện tài liệu đã sẵn sàng; chọn phiên bản hiện
 * tại. Liên kết ngoài chỉ chọn được khi bật `includeLinks`.
 */
export function DocumentPicker(props: DocumentPickerProps) {
  const t = useTranslations();
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[90dvh] flex-col gap-4 p-5 sm:max-w-lg"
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

function PickerBody({
  multiple,
  accept,
  includeLinks = false,
  onPick,
  onOpenChange,
}: DocumentPickerProps) {
  const t = useTranslations();
  const versionLine = useVersionLine();
  const searchId = useId();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim());
  const [picked, setPicked] = useState<Map<string, PickedVersion>>(new Map());
  const params = new URLSearchParams({
    all: "true",
    limit: "50",
    sort: "updated",
  });
  if (query) params.set("q", query);
  if (accept?.length === 1) params.set("format", accept[0]!);
  const list = useApiQuery<{ items: DocumentRowView[] }>(
    `/api/m04/documents?${params}`,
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

  const choose = (row: DocumentRowView) => {
    const value = toPicked(row);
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

  return (
    <>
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
          placeholder={t("m04LibrarySearch")}
          value={q}
          maxLength={100}
          autoFocus
          onChange={(event) => setQ(event.target.value)}
        />
      </div>
      <div className="-mx-1 min-h-48 flex-1 overflow-y-auto px-1">
        {!list.data ? (
          <div className="grid gap-2">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : rows.length ? (
          <ul className="grid gap-1" aria-busy={list.isFetching}>
            {rows.map((row) => {
              const value = toPicked(row);
              const allowed =
                value !== null &&
                (!accept ||
                  (value.group !== "LINK" && accept.includes(value.group)));
              const selected = picked.has(row.id);
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    disabled={!allowed}
                    aria-pressed={multiple ? selected : undefined}
                    onClick={() => choose(row)}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                      selected ? "border-primary bg-accent" : "hover:bg-muted",
                      !allowed && "cursor-not-allowed opacity-50",
                    )}
                  >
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
                          ? versionLine(row.current)
                          : t("m04LibraryPickerNotReady")}
                      </span>
                    </span>
                    {multiple ? (
                      <input
                        type="checkbox"
                        tabIndex={-1}
                        aria-hidden
                        readOnly
                        checked={selected}
                        className="size-4 accent-primary"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="grid justify-items-center gap-2 py-8 text-center text-sm text-muted-foreground">
            <p>{query ? t("m04LibraryNoMatch") : t("m04LibraryPickerEmpty")}</p>
            <Link
              href={LIBRARY_BASE}
              className="font-medium text-primary hover:underline"
            >
              {t("m04LibraryPickerOpenLibrary")}
            </Link>
          </div>
        )}
      </div>
      <DialogFooter className="-mx-5 -mb-5 px-5">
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
      </DialogFooter>
    </>
  );
}
