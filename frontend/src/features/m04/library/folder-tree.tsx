"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  Library,
  ListTree,
  MoreHorizontal,
  Share2,
  Star,
  Trash2,
} from "lucide-react";
import { folderColors } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@qllh/ui/components/sheet";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest } from "@/lib/api-client";
import { LIBRARY_BASE } from "./library-parts";
import { ShareDialog } from "./share-dialog";
import type { FolderView } from "./types";

/** Màu chấm thư mục (token màu dùng chung với nhật ký). */
export const FOLDER_DOT: Record<string, string> = {
  gray: "text-slate-500",
  red: "text-red-500",
  orange: "text-orange-500",
  yellow: "text-amber-500",
  green: "text-emerald-500",
  teal: "text-teal-500",
  blue: "text-sky-500",
  purple: "text-violet-500",
  pink: "text-pink-500",
};

type Tree = Map<string | null, FolderView[]>;

function buildTree(folders: FolderView[]): Tree {
  const tree: Tree = new Map();
  for (const folder of folders) {
    if (folder.isRoot) continue;
    const list = tree.get(folder.parentId) ?? [];
    list.push(folder);
    tree.set(folder.parentId, list);
  }
  return tree;
}

/** Danh sách phẳng có thụt lề để chọn thư mục đích (di chuyển, tải lên). */
export function folderOptions(folders: FolderView[], rootLabel: string) {
  const tree = buildTree(folders);
  const root = folders.find((folder) => folder.isRoot);
  const options: { value: string; label: string; depth: number }[] = [];
  if (root) options.push({ value: root.id, label: rootLabel, depth: 0 });
  const walk = (parentId: string | null, depth: number) => {
    for (const folder of tree.get(parentId) ?? []) {
      options.push({
        value: folder.id,
        label: `${"  ".repeat(depth)}${folder.name}`,
        depth,
      });
      walk(folder.id, depth + 1);
    }
  };
  if (root) walk(root.id, 1);
  return options;
}

export type FolderTreeProps = {
  folders: FolderView[];
  rootId: string;
  activeFolderId: string | null;
  view: "folder" | "favorite" | "trash";
  trashCount: number;
};

/**
 * Cây thư mục (thiết kế 12.2): nền riêng, thu gọn được từng nhánh; Yêu thích
 * và Thùng rác ở dưới. Điện thoại mở trong sheet.
 */
export function FolderTree(props: FolderTreeProps) {
  const t = useTranslations();
  const [sheetOpen, setSheetOpen] = useState(false);
  const panel = <TreePanel {...props} onNavigate={() => setSheetOpen(false)} />;
  return (
    <>
      <div className="lg:hidden">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => setSheetOpen(true)}
        >
          <ListTree aria-hidden />
          {t("m04LibraryFolders")}
        </Button>
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="left" className="w-[min(20rem,90vw)] p-0">
            <SheetHeader className="border-b">
              <SheetTitle>{t("m04LibraryFolders")}</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto p-2">{panel}</div>
          </SheetContent>
        </Sheet>
      </div>
      <aside
        aria-label={t("m04LibraryFolders")}
        className="hidden min-w-0 self-start rounded-xl border bg-muted/40 p-2 lg:sticky lg:top-4 lg:block"
      >
        {panel}
      </aside>
    </>
  );
}

function TreePanel({
  folders,
  rootId,
  activeFolderId,
  view,
  trashCount,
  onNavigate,
}: FolderTreeProps & { onNavigate: () => void }) {
  const t = useTranslations();
  const router = useRouter();
  const tree = useMemo(() => buildTree(folders), [folders]);
  const ancestors = useMemo(() => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const open = new Set<string>();
    let current = activeFolderId ? byId.get(activeFolderId) : undefined;
    while (current?.parentId) {
      open.add(current.parentId);
      current = byId.get(current.parentId);
    }
    return open;
  }, [folders, activeFolderId]);
  const [expanded, setExpanded] = useState<Set<string>>(ancestors);
  const [dialog, setDialog] = useState<FolderDialogState>(null);
  const root = folders.find((folder) => folder.isRoot);
  const rootActive = view === "folder" && (activeFolderId ?? rootId) === rootId;

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderLevel = (parentId: string, depth: number): React.ReactNode => {
    const children = tree.get(parentId) ?? [];
    if (!children.length) return null;
    return (
      <ul
        role={depth === 1 ? "tree" : "group"}
        className="grid min-w-0 gap-0.5"
      >
        {children.map((folder) => {
          const hasChildren = Boolean(tree.get(folder.id)?.length);
          const open = expanded.has(folder.id);
          const active = view === "folder" && activeFolderId === folder.id;
          return (
            <li
              key={folder.id}
              role="treeitem"
              aria-expanded={hasChildren ? open : undefined}
              aria-selected={active}
              className="min-w-0"
            >
              <div
                className={cn(
                  "group/folder flex min-h-10 min-w-0 items-center gap-0.5 rounded-lg pr-1 text-sm",
                  active
                    ? "bg-accent text-accent-foreground font-medium"
                    : "hover:bg-muted",
                )}
                style={{ paddingLeft: `${(depth - 1) * 0.75}rem` }}
              >
                <button
                  type="button"
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background",
                    !hasChildren && "invisible",
                  )}
                  aria-label={
                    open ? t("m04LibraryCollapse") : t("m04LibraryExpand")
                  }
                  onClick={() => toggle(folder.id)}
                >
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "size-4 transition-transform",
                      open && "rotate-90",
                    )}
                  />
                </button>
                <Link
                  href={`${LIBRARY_BASE}?folder=${encodeURIComponent(folder.id)}`}
                  onClick={onNavigate}
                  className="flex min-w-0 flex-1 items-center gap-2 py-2 outline-none focus-visible:underline"
                >
                  {active ? (
                    <FolderOpen
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0",
                        FOLDER_DOT[folder.color ?? ""] ?? "text-primary",
                      )}
                    />
                  ) : (
                    <Folder
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0",
                        FOLDER_DOT[folder.color ?? ""] ??
                          "text-muted-foreground",
                      )}
                    />
                  )}
                  <span className="truncate">{folder.name}</span>
                  {folder.favorite ? (
                    <Star
                      aria-label={t("m04LibraryFavorite")}
                      className="size-3 shrink-0 fill-amber-400 text-amber-400"
                    />
                  ) : null}
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                    {folder.documentCount || ""}
                  </span>
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={t("m04LibraryFolderActions", {
                      name: folder.name,
                    })}
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="opacity-100 lg:opacity-0 lg:group-hover/folder:opacity-100 lg:focus-visible:opacity-100 lg:data-popup-open:opacity-100"
                      />
                    }
                  >
                    <MoreHorizontal />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem
                      onClick={() =>
                        setDialog({ kind: "create", parentId: folder.id })
                      }
                    >
                      <FolderPlus />
                      {t("m04LibraryNewSubfolder")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setDialog({ kind: "edit", folder })}
                    >
                      {t("m04LibraryFolderEdit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setDialog({ kind: "move", folder })}
                    >
                      {t("m04LibraryMove")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        void apiRequest(`/api/m04/folders/${folder.id}`, {
                          method: "PATCH",
                          body: {
                            expectedVersion: folder.version,
                            favorite: !folder.favorite,
                          },
                        }).then(() => router.refresh())
                      }
                    >
                      {folder.favorite
                        ? t("m04LibraryUnfavorite")
                        : t("m04LibraryFavorite")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setDialog({ kind: "share", folder })}
                    >
                      <Share2 />
                      {t("m04LibraryShareFolder")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => setDialog({ kind: "delete", folder })}
                    >
                      <Trash2 />
                      {t("m04LibraryFolderDelete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {hasChildren && open ? renderLevel(folder.id, depth + 1) : null}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <nav className="grid min-w-0 gap-2">
      <div className="flex min-w-0 items-center gap-1">
        <Link
          href={LIBRARY_BASE}
          onClick={onNavigate}
          aria-current={rootActive ? "page" : undefined}
          className={cn(
            "flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-sm",
            rootActive
              ? "bg-accent font-medium text-accent-foreground"
              : "hover:bg-muted",
          )}
        >
          <Library aria-hidden className="size-4 text-primary" />
          {t("m04LibraryAll")}
          {root?.documentCount ? (
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">
              {root.documentCount}
            </span>
          ) : null}
        </Link>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("m04LibraryNewFolder")}
          onClick={() =>
            setDialog({ kind: "create", parentId: activeFolderId ?? rootId })
          }
        >
          <FolderPlus />
        </Button>
      </div>
      {tree.get(rootId)?.length ? (
        renderLevel(rootId, 1)
      ) : (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {t("m04LibraryNoFolders")}
        </p>
      )}
      <div className="mt-2 grid gap-0.5 border-t pt-2">
        <Link
          href={`${LIBRARY_BASE}?view=favorite`}
          onClick={onNavigate}
          aria-current={view === "favorite" ? "page" : undefined}
          className={cn(
            "flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm",
            view === "favorite"
              ? "bg-accent font-medium text-accent-foreground"
              : "hover:bg-muted",
          )}
        >
          <Star aria-hidden className="size-4 text-amber-500" />
          {t("m04LibraryFavorites")}
        </Link>
        <Link
          href={`${LIBRARY_BASE}?view=trash`}
          onClick={onNavigate}
          aria-current={view === "trash" ? "page" : undefined}
          className={cn(
            "flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm",
            view === "trash"
              ? "bg-accent font-medium text-accent-foreground"
              : "hover:bg-muted",
          )}
        >
          <Trash2 aria-hidden className="size-4 text-muted-foreground" />
          {t("m04LibraryTrash")}
          {trashCount ? (
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">
              {trashCount}
            </span>
          ) : null}
        </Link>
      </div>
      <FolderDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        folders={folders}
      />
    </nav>
  );
}

type FolderDialogState =
  | { kind: "create"; parentId: string }
  | { kind: "edit"; folder: FolderView }
  | { kind: "move"; folder: FolderView }
  | { kind: "delete"; folder: FolderView }
  | { kind: "share"; folder: FolderView }
  | null;

/** Hộp thoại tạo/sửa/di chuyển/xóa thư mục (dùng ở cây và thanh trên). */
export function FolderDialogs({
  dialog,
  onClose,
  folders,
}: {
  dialog: FolderDialogState;
  onClose: () => void;
  folders: FolderView[];
}) {
  const t = useTranslations();
  const onOpenChange = (open: boolean) => (open ? undefined : onClose());
  if (!dialog) return null;
  if (dialog.kind === "share")
    return (
      <ShareDialog
        open
        onOpenChange={onOpenChange}
        source={{
          kind: "folder",
          folderId: dialog.folder.id,
          name: dialog.folder.name,
        }}
        onDone={onClose}
      />
    );
  if (dialog.kind === "create" || dialog.kind === "edit") {
    const folder = dialog.kind === "edit" ? dialog.folder : null;
    return (
      <ActionDialog
        open
        onOpenChange={onOpenChange}
        title={folder ? t("m04LibraryFolderEdit") : t("m04LibraryNewFolder")}
        submitLabel={
          folder ? t("m04LibrarySaveFolder") : t("m04LibraryCreateFolder")
        }
        successText={
          folder ? t("m04LibraryFolderSaved") : t("m04LibraryFolderCreated")
        }
        reason={false}
        onSubmit={(form) => {
          const body = {
            name: String(form.get("name") ?? ""),
            color: String(form.get("color") ?? "") || null,
            description: String(form.get("description") ?? "") || null,
          };
          return folder
            ? apiRequest(`/api/m04/folders/${folder.id}`, {
                method: "PATCH",
                body: { ...body, expectedVersion: folder.version },
              })
            : apiRequest("/api/m04/folders", {
                body: {
                  ...body,
                  parentId: (dialog as { parentId: string }).parentId,
                },
              });
        }}
      >
        <Field>
          <FieldLabel htmlFor="folder-name">
            {t("m04LibraryFolderName")}
          </FieldLabel>
          <Input
            id="folder-name"
            name="name"
            required
            maxLength={100}
            defaultValue={folder?.name ?? ""}
            autoFocus
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="folder-color">
            {t("m04LibraryFolderColor")}
          </FieldLabel>
          <NativeSelect
            id="folder-color"
            name="color"
            defaultValue={folder?.color ?? ""}
          >
            <NativeSelectOption value="">
              {t("m04LibraryFolderColorNone")}
            </NativeSelectOption>
            {folderColors.map((color) => (
              <NativeSelectOption key={color} value={color}>
                {t(`m04Color${color[0]!.toUpperCase()}${color.slice(1)}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel htmlFor="folder-description">
            {t("m04LibraryDescription")}
          </FieldLabel>
          <Textarea
            id="folder-description"
            name="description"
            rows={2}
            maxLength={1000}
            defaultValue={folder?.description ?? ""}
          />
        </Field>
      </ActionDialog>
    );
  }
  if (dialog.kind === "move") {
    const options = folderOptions(folders, t("m04LibraryAll"));
    return (
      <ActionDialog
        open
        onOpenChange={onOpenChange}
        title={t("m04LibraryMoveFolderTitle", { name: dialog.folder.name })}
        description={t("m04LibraryMoveFolderHint")}
        submitLabel={t("m04LibraryMoveHere")}
        successText={t("m04LibraryFolderMoved")}
        reason={false}
        onSubmit={(form) =>
          apiRequest(`/api/m04/folders/${dialog.folder.id}/move`, {
            body: {
              parentId: String(form.get("parentId") ?? ""),
              expectedVersion: dialog.folder.version,
            },
          })
        }
      >
        <Field>
          <FieldLabel htmlFor="folder-target">
            {t("m04LibraryTargetFolder")}
          </FieldLabel>
          <NativeSelect
            id="folder-target"
            name="parentId"
            defaultValue={dialog.folder.parentId ?? ""}
          >
            {options
              .filter((option) => option.value !== dialog.folder.id)
              .map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
          </NativeSelect>
        </Field>
      </ActionDialog>
    );
  }
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m04LibraryFolderDeleteTitle", { name: dialog.folder.name })}
      description={t("m04LibraryFolderDeleteHint")}
      submitLabel={t("m04LibraryFolderDelete")}
      successText={t("m04LibraryFolderDeleted")}
      destructive
      reason={false}
      onSubmit={() =>
        apiRequest(`/api/m04/folders/${dialog.folder.id}/trash`, { body: {} })
      }
    />
  );
}
