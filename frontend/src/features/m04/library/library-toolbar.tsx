"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Input } from "@qllh/ui/components/input";
import { cn } from "@qllh/ui/lib/utils";
import { FolderActionsMenu } from "./folder-tree";
import { useLibraryDnd } from "./library-dnd";
import { LIBRARY_BASE } from "./paths";
import type { FolderView } from "./types";

export type ChipOption = { label: string; href: string; active: boolean };

export type FilterChip = {
  /** Tên bộ lọc, ví dụ "Định dạng". */
  label: string;
  /** Giá trị đang chọn; có thì chip tô đậm và hiện nút bỏ lọc. */
  value?: string;
  /** Chữ hiện trên chip khi chưa chọn gì (mặc định là `label`). */
  display?: string;
  clearHref?: string;
  options: ChipOption[];
  /** Nhóm phụ trong cùng menu (ví dụ chiều sắp xếp). */
  extra?: { label: string; options: ChipOption[] };
};

/**
 * Thanh công cụ kiểu Google Drive: ô tìm kiếm và các chip lọc mở menu, chọn là
 * áp dụng ngay (không cần nút "Lọc"). Mọi trạng thái nằm trên URL.
 */
export function LibraryToolbar({
  search,
  chips,
  clearHref,
  end,
}: {
  search: {
    label: string;
    value?: string;
    /** Tham số giữ nguyên khi tìm (thư mục, bộ lọc, sắp xếp). */
    hidden: Record<string, string | undefined>;
  };
  chips: FilterChip[];
  /** Có khi đang lọc/tìm: link xóa hết, giữ thư mục đang mở. */
  clearHref?: string;
  /** Phần tử ở cuối thanh (nút chuyển Thẻ/Danh sách). */
  end?: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center gap-2 border-b p-3">
      <form
        action={LIBRARY_BASE}
        method="GET"
        role="search"
        className="relative w-full sm:w-auto sm:min-w-64 sm:flex-1 lg:max-w-md"
      >
        {Object.entries(search.hidden).map(([name, value]) =>
          value ? (
            <input key={name} type="hidden" name={name} value={value} />
          ) : null,
        )}
        <label htmlFor="library-search" className="sr-only">
          {search.label}
        </label>
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="library-search"
          type="search"
          name="q"
          defaultValue={search.value ?? ""}
          placeholder={search.label}
          className="h-10 rounded-full bg-muted/60 pl-9 focus-visible:bg-background"
        />
        <button type="submit" className="sr-only">
          {t("filterApply")}
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <Chip key={chip.label} chip={chip} />
        ))}
        {clearHref ? (
          <Button
            variant="ghost"
            size="sm"
            className="min-h-9 rounded-full"
            nativeButton={false}
            render={<Link href={clearHref} />}
          >
            <X aria-hidden />
            {t("filterClear")}
          </Button>
        ) : null}
      </div>
      {end ? <div className="ml-auto">{end}</div> : null}
    </div>
  );
}

function Chip({ chip }: { chip: FilterChip }) {
  const t = useTranslations();
  const router = useRouter();
  const active = Boolean(chip.value);
  const item = (option: ChipOption) => (
    <DropdownMenuItem
      key={option.href}
      onClick={() => router.push(option.href, { scroll: false })}
    >
      <Check
        aria-hidden
        className={cn("size-4", option.active ? "opacity-100" : "opacity-0")}
      />
      {option.label}
    </DropdownMenuItem>
  );
  return (
    <span
      className={cn(
        "inline-flex min-h-9 items-center rounded-full border text-sm transition-colors",
        active
          ? "border-primary/30 bg-primary/10 text-primary dark:bg-primary/20"
          : "bg-background hover:bg-muted",
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex min-h-9 items-center gap-1.5 rounded-full py-1 pr-2.5 pl-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {active ? (
            <>
              <span className="sr-only">{chip.label}: </span>
              {chip.value}
            </>
          ) : (
            (chip.display ?? chip.label)
          )}
          <ChevronDown aria-hidden className="size-4 opacity-70" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {chip.options.length ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel>{chip.label}</DropdownMenuLabel>
              {chip.options.map(item)}
            </DropdownMenuGroup>
          ) : null}
          {chip.extra ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>{chip.extra.label}</DropdownMenuLabel>
                {chip.extra.options.map(item)}
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {active && chip.clearHref ? (
        <Link
          href={chip.clearHref}
          scroll={false}
          aria-label={t("m04LibraryRemoveFilter", { name: chip.label })}
          className="mr-1 flex size-7 items-center justify-center rounded-full hover:bg-primary/15"
        >
          <X aria-hidden className="size-3.5" />
        </Link>
      ) : null}
    </span>
  );
}

/**
 * Đường dẫn thư mục kiểu Drive: "Kho của tôi › HSK1 › Bài 1 ▾". Mục cuối mở
 * menu thao tác của thư mục đang xem.
 */
export function FolderBreadcrumb({
  label,
  rootLabel,
  trail,
  folders,
  readOnly,
}: {
  label: string;
  rootLabel: string;
  trail: FolderView[];
  folders: FolderView[];
  readOnly: boolean;
}) {
  const current = trail.at(-1);
  const dnd = useLibraryDnd();
  const rootId = folders.find((folder) => folder.isRoot)?.id;
  // Mục trên đường dẫn cũng là chỗ thả khi kéo tài liệu/thư mục (như Drive).
  const drop = (id: string | undefined) =>
    id
      ? {
          ...dnd.dropProps(id),
          "data-drop-over": dnd.overId === id || undefined,
        }
      : {};
  const dropTone =
    "rounded-full data-drop-over:bg-primary/10 data-drop-over:outline-2 data-drop-over:outline-primary dark:data-drop-over:bg-primary/20";
  return (
    <nav aria-label={label} className="min-w-0">
      <ol className="flex min-h-10 flex-wrap items-center gap-0.5 text-lg">
        <li {...drop(rootId)} className={cn("flex items-center", dropTone)}>
          {current ? (
            <Link
              href={LIBRARY_BASE}
              className="rounded-full px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {rootLabel}
            </Link>
          ) : (
            <span aria-current="page" className="px-2 py-1 font-semibold">
              {rootLabel}
            </span>
          )}
        </li>
        {trail.map((folder) => (
          <li key={folder.id} className="flex min-w-0 items-center gap-0.5">
            <span aria-hidden className="text-muted-foreground">
              ›
            </span>
            {folder === current ? (
              readOnly ? (
                <span aria-current="page" className="px-2 py-1 font-semibold">
                  {folder.name}
                </span>
              ) : (
                <FolderActionsMenu
                  folders={folders}
                  folder={folder}
                  align="start"
                  trigger={
                    <button
                      type="button"
                      aria-current="page"
                      className="inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-1 font-semibold hover:bg-muted"
                    />
                  }
                >
                  <span className="truncate">{folder.name}</span>
                  <ChevronDown aria-hidden className="size-4 shrink-0" />
                </FolderActionsMenu>
              )
            ) : (
              <Link
                href={`${LIBRARY_BASE}?folder=${encodeURIComponent(folder.id)}`}
                {...drop(folder.id)}
                className={cn(
                  "truncate rounded-full px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground",
                  dropTone,
                )}
              >
                {folder.name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
