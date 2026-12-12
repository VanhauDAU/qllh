"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Ban,
  Check,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Library,
  ListTree,
  MoreVertical,
  Pencil,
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
import { cn } from "@qllh/ui/lib/utils";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest } from "@/lib/api-client";
import { QuotaMeter, type QuotaMeterProps } from "../shared/quota-meter";
import { useLibraryDnd } from "./library-dnd";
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

/** Nền ô chọn màu (cùng sắc với `FOLDER_DOT`). */
const FOLDER_SWATCH: Record<string, string> = {
  gray: "bg-slate-500",
  red: "bg-red-500",
  orange: "bg-orange-500",
  yellow: "bg-amber-500",
  green: "bg-emerald-500",
  teal: "bg-teal-500",
  blue: "bg-sky-500",
  purple: "bg-violet-500",
  pink: "bg-pink-500",
};

const colorName = (color: string) =>
  `m04Color${color[0]!.toUpperCase()}${color.slice(1)}`;

/** Dấu * cho trường bắt buộc (ẩn với trình đọc màn hình; ô nhập đã `required`). */
function Required() {
  return (
    <span aria-hidden className="text-destructive">
      *
    </span>
  );
}

/**
 * Nội dung hộp thoại tạo/sửa thư mục: thư mục xem trước theo màu đang chọn,
 * tên (bắt buộc) và ô màu bấm chọn (radio). Không sửa mô tả ở đây nên mô tả
 * cũ (nếu có) được giữ nguyên.
 */
function FolderFields({ folder }: { folder: FolderView | null }) {
  const t = useTranslations();
  const [color, setColor] = useState(folder?.color ?? "");
  const [name, setName] = useState(folder?.name ?? "");
  return (
    <div className="grid gap-5">
      <div className="flex items-end gap-3">
        <span
          aria-hidden
          className="grid size-12 shrink-0 place-items-center rounded-xl border bg-muted/50"
        >
          <Folder
            className={cn(
              "size-7",
              color ? FOLDER_DOT[color] : "text-muted-foreground",
            )}
            fill="currentColor"
            fillOpacity={0.2}
          />
        </span>
        <Field className="min-w-0 flex-1">
          <FieldLabel htmlFor="folder-name">
            {t("m04LibraryFolderName")} <Required />
          </FieldLabel>
          <Input
            id="folder-name"
            name="name"
            required
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("m04LibraryFolderNamePlaceholder")}
            autoFocus
          />
        </Field>
      </div>
      <fieldset className="grid gap-2.5">
        <legend className="mb-2.5 text-sm font-medium">
          {t("m04LibraryFolderColor")}
        </legend>
        <div className="flex flex-wrap gap-2">
          {["", ...folderColors].map((value) => {
            const label = value
              ? t(colorName(value))
              : t("m04LibraryFolderColorNone");
            const active = color === value;
            return (
              <label key={value || "none"} title={label} className="relative">
                <input
                  type="radio"
                  name="color"
                  value={value}
                  checked={active}
                  onChange={() => setColor(value)}
                  aria-label={label}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    "grid size-8 cursor-pointer place-items-center rounded-full ring-offset-2 ring-offset-background transition-shadow peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 hover:ring-2 hover:ring-border",
                    value
                      ? cn(FOLDER_SWATCH[value], "text-white")
                      : "border border-dashed bg-background text-muted-foreground",
                    active && "ring-2 ring-foreground hover:ring-foreground",
                  )}
                >
                  {active && value ? (
                    <Check aria-hidden className="size-4" strokeWidth={3} />
                  ) : !value ? (
                    <Ban aria-hidden className="size-4" />
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {t("m04LibraryFolderColorChosen", {
            name: color ? t(colorName(color)) : t("m04LibraryFolderColorNone"),
          })}
        </p>
      </fieldset>
    </div>
  );
}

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
  /** Dung lượng workspace, hiện ở cuối cột trái như Google Drive. */
  usage?: Pick<
    QuotaMeterProps,
    "usedBytes" | "reservedBytes" | "limitBytes" | "submissionBytes"
  > | null;
};

/**
 * Cột trái kiểu Google Drive (thiết kế 12.2): nút gốc "Kho của tôi" mở ra cây
 * thư mục lồng nhau, Yêu thích và Thùng rác ở dưới, dung lượng ở cuối. Điện
 * thoại mở trong sheet.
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
        className="hidden min-w-0 self-start rounded-xl border bg-card p-2 lg:sticky lg:top-4 lg:block"
      >
        {panel}
      </aside>
    </>
  );
}

const ROW =
  "group/folder flex min-h-9 min-w-0 items-center gap-0.5 rounded-full pr-1 text-sm transition-colors";
const ROW_ACTIVE = "bg-primary/10 font-medium text-primary dark:bg-primary/20";
const ROW_IDLE = "text-foreground hover:bg-muted";
/** Thư mục đang được rê tài liệu/thư mục lên để thả. */
const ROW_DROP =
  "bg-primary/10 outline-2 -outline-offset-2 outline-primary dark:bg-primary/20";
/** Mỗi cấp lùi vào 1rem, đủ thấy rõ quan hệ cha – con. */
const INDENT_REM = 1;

function TreePanel({
  folders,
  rootId,
  activeFolderId,
  view,
  trashCount,
  usage,
  onNavigate,
}: FolderTreeProps & { onNavigate: () => void }) {
  const t = useTranslations();
  const tree = useMemo(() => buildTree(folders), [folders]);
  const ancestors = useMemo(() => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const open = new Set<string>([rootId]);
    let current = activeFolderId ? byId.get(activeFolderId) : undefined;
    while (current?.parentId) {
      open.add(current.parentId);
      current = byId.get(current.parentId);
    }
    return open;
  }, [folders, activeFolderId, rootId]);
  const [expanded, setExpanded] = useState<Set<string>>(ancestors);
  // Mở thư mục ở danh sách bên phải thì cây tự bung tới thư mục đó.
  const [seen, setSeen] = useState(ancestors);
  if (seen !== ancestors) {
    setSeen(ancestors);
    setExpanded((prev) => new Set([...prev, ...ancestors]));
  }
  const [creating, setCreating] = useState<string | null>(null);
  const dnd = useLibraryDnd();
  // Rê vào thư mục đang thu gọn một lúc thì tự mở ra để thả sâu hơn (như Drive).
  const hoverId = dnd.overId;
  useEffect(() => {
    if (!hoverId || expanded.has(hoverId) || !tree.get(hoverId)?.length) return;
    const timer = setTimeout(
      () => setExpanded((prev) => new Set([...prev, hoverId])),
      700,
    );
    return () => clearTimeout(timer);
  }, [hoverId, expanded, tree]);
  const rootActive = view === "folder" && (activeFolderId ?? rootId) === rootId;
  const rootOpen = expanded.has(rootId);
  const rootHasChildren = Boolean(tree.get(rootId)?.length);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chevron = (id: string, hasChildren: boolean, open: boolean) => (
    <button
      type="button"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground",
        !hasChildren && "invisible",
      )}
      aria-label={open ? t("m04LibraryCollapse") : t("m04LibraryExpand")}
      tabIndex={hasChildren ? 0 : -1}
      onClick={() => toggle(id)}
    >
      <ChevronRight
        aria-hidden
        className={cn(
          "size-4 transition-transform motion-reduce:transition-none",
          open && "rotate-90",
        )}
      />
    </button>
  );

  const renderLevel = (parentId: string, depth: number): React.ReactNode => {
    const children = tree.get(parentId) ?? [];
    if (!children.length) return null;
    return (
      <ul role="group" className="grid min-w-0 gap-0.5">
        {children.map((folder) => {
          const hasChildren = Boolean(tree.get(folder.id)?.length);
          const open = expanded.has(folder.id);
          const active = view === "folder" && activeFolderId === folder.id;
          const color = FOLDER_DOT[folder.color ?? ""];
          return (
            <li
              key={folder.id}
              role="treeitem"
              aria-expanded={hasChildren ? open : undefined}
              aria-selected={active}
              className="min-w-0"
            >
              <div
                {...dnd.dragProps({ kind: "folder", folder })}
                {...dnd.dropProps(folder.id)}
                aria-busy={dnd.isMoving(folder.id) || undefined}
                className={cn(
                  ROW,
                  active ? ROW_ACTIVE : ROW_IDLE,
                  dnd.overId === folder.id && ROW_DROP,
                  dnd.isMoving(folder.id) && "pointer-events-none opacity-50",
                )}
                style={{ paddingLeft: `${depth * INDENT_REM}rem` }}
              >
                {chevron(folder.id, hasChildren, open)}
                <Link
                  href={`${LIBRARY_BASE}?folder=${encodeURIComponent(folder.id)}`}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  title={folder.name}
                  draggable={false}
                  className="flex min-w-0 flex-1 items-center gap-2 py-1.5 outline-none focus-visible:underline"
                >
                  {active ? (
                    <FolderOpen
                      aria-hidden
                      className={cn("size-4 shrink-0", color ?? "text-primary")}
                    />
                  ) : (
                    <Folder
                      aria-hidden
                      className={cn(
                        "size-4 shrink-0",
                        color ?? "text-muted-foreground",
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
                </Link>
                <FolderActionsMenu
                  folders={folders}
                  folder={folder}
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="rounded-full opacity-100 lg:opacity-0 lg:group-hover/folder:opacity-100 lg:focus-visible:opacity-100 lg:data-popup-open:opacity-100"
                    />
                  }
                >
                  <MoreVertical />
                </FolderActionsMenu>
              </div>
              {hasChildren && open ? renderLevel(folder.id, depth + 1) : null}
            </li>
          );
        })}
      </ul>
    );
  };

  const navLink = (
    href: string,
    active: boolean,
    icon: React.ReactNode,
    label: string,
    count?: number,
  ) => (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-9 items-center gap-3 rounded-full px-3 text-sm transition-colors",
        active ? ROW_ACTIVE : ROW_IDLE,
      )}
    >
      {icon}
      {label}
      {count ? (
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {count}
        </span>
      ) : null}
    </Link>
  );

  return (
    <nav className="grid min-w-0 gap-1">
      <ul role="tree" className="grid min-w-0 gap-0.5">
        <li
          role="treeitem"
          aria-expanded={rootHasChildren ? rootOpen : undefined}
          aria-selected={rootActive}
          className="min-w-0"
        >
          <div
            {...dnd.dropProps(rootId)}
            className={cn(
              ROW,
              rootActive ? ROW_ACTIVE : ROW_IDLE,
              dnd.overId === rootId && ROW_DROP,
            )}
          >
            {chevron(rootId, rootHasChildren, rootOpen)}
            <Link
              href={LIBRARY_BASE}
              onClick={onNavigate}
              aria-current={rootActive ? "page" : undefined}
              className="flex min-w-0 flex-1 items-center gap-2 py-1.5 outline-none focus-visible:underline"
            >
              <Library aria-hidden className="size-4 shrink-0 text-primary" />
              <span className="truncate">{t("m04LibraryAll")}</span>
            </Link>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={t("m04LibraryNewFolder")}
              onClick={() =>
                setCreating(
                  view === "folder" ? (activeFolderId ?? rootId) : rootId,
                )
              }
            >
              <FolderPlus />
            </Button>
          </div>
          {rootOpen ? renderLevel(rootId, 1) : null}
        </li>
      </ul>
      {rootHasChildren ? null : (
        <p className="px-3 py-1 pl-10 text-xs text-muted-foreground">
          {t("m04LibraryNoFolders")}
        </p>
      )}
      <div className="mt-1 grid gap-0.5 border-t pt-2">
        {navLink(
          `${LIBRARY_BASE}?view=favorite`,
          view === "favorite",
          <Star aria-hidden className="size-4 shrink-0 text-amber-500" />,
          t("m04LibraryFavorites"),
        )}
        {navLink(
          `${LIBRARY_BASE}?view=trash`,
          view === "trash",
          <Trash2
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />,
          t("m04LibraryTrash"),
          trashCount,
        )}
      </div>
      {usage ? (
        <div className="mt-1 border-t px-3 pt-3 pb-1">
          <QuotaMeter
            variant="compact"
            usedBytes={usage.usedBytes}
            reservedBytes={usage.reservedBytes}
            limitBytes={usage.limitBytes}
            submissionBytes={usage.submissionBytes}
            className="min-w-0"
          />
        </div>
      ) : null}
      <FolderDialogs
        dialog={creating ? { kind: "create", parentId: creating } : null}
        onClose={() => setCreating(null)}
        folders={folders}
      />
    </nav>
  );
}

/**
 * Menu "⋮" của một thư mục, dùng chung cho cây, dòng thư mục trong danh sách
 * và đường dẫn phía trên: mở, thư mục con mới, sửa, di chuyển, yêu thích, chia
 * sẻ, xóa. Tự giữ hộp thoại của mình.
 */
export function FolderActionsMenu({
  folders,
  folder: target,
  trigger,
  children,
  align = "end",
  showOpen = false,
}: {
  /** Toàn bộ cây (để chọn thư mục đích khi di chuyển). */
  folders: FolderView[];
  folder: FolderView;
  trigger: React.ReactElement;
  children: React.ReactNode;
  align?: "start" | "end";
  /** Thêm mục "Mở" (dùng ở dòng thư mục của danh sách). */
  showOpen?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [dialog, setDialog] = useState<FolderDialogState>(null);
  const href = `${LIBRARY_BASE}?folder=${encodeURIComponent(target.id)}`;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("m04LibraryFolderActions", { name: target.name })}
          render={trigger}
        >
          {children}
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-52">
          {showOpen ? (
            <>
              <DropdownMenuItem onClick={() => router.push(href)}>
                <FolderOpen />
                {t("m04LibraryOpenFolder", { name: target.name })}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem
            onClick={() => setDialog({ kind: "create", parentId: target.id })}
          >
            <FolderPlus />
            {t("m04LibraryNewSubfolder")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => setDialog({ kind: "edit", folder: target })}
          >
            <Pencil />
            {t("m04LibraryFolderEdit")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => setDialog({ kind: "move", folder: target })}
          >
            <FolderInput />
            {t("m04LibraryMove")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              void apiRequest(`/api/m04/folders/${target.id}`, {
                method: "PATCH",
                body: {
                  expectedVersion: target.version,
                  favorite: !target.favorite,
                },
              }).then(() => router.refresh())
            }
          >
            <Star />
            {target.favorite
              ? t("m04LibraryUnfavorite")
              : t("m04LibraryFavorite")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => setDialog({ kind: "share", folder: target })}
          >
            <Share2 />
            {t("m04LibraryShareFolder")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDialog({ kind: "delete", folder: target })}
          >
            <Trash2 />
            {t("m04LibraryFolderDelete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FolderDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        folders={folders}
      />
    </>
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
        <FolderFields folder={folder} />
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
