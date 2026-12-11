import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { formatGroups } from "@qllh/domain";
import {
  libraryStats,
  listDocuments,
  listFolderTree,
  listTrash,
} from "@qllh/services";
import type { SearchParams } from "@/features/portals/admin/types";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { ListPagination } from "@/features/portals/shared/list-pagination";
import { PageHeader } from "@/features/portals/shared/page-header";
import { getViewer } from "@/features/portals/shared/viewer";
import { DocumentList, type SortDir, type SortKey } from "./document-list";
import { FolderTree } from "./folder-tree";
import { LibraryActions, LibraryDropZone } from "./library-actions";
import { LibraryDndProvider } from "./library-dnd";
import { LayoutToggle, LibraryLayoutProvider } from "./library-layout";
import { FolderBreadcrumb, LibraryToolbar } from "./library-toolbar";
import {
  LIBRARY_BASE,
  LIBRARY_LAYOUT_COOKIE,
  parseLibraryLayout,
} from "./paths";
import { TrashList } from "./trash-list";
import { serializable, type FolderView } from "./types";
import { LiveRouterRefresh } from "@/features/realtime/use-live-refresh";

const PAGE_SIZE = 20;
const SORTS = ["updated", "name", "created", "bytes"] as const;

/**
 * Trang Kho tài liệu của giáo viên (thiết kế 12.2): hero một nút chính "Tải
 * lên", dung lượng gọn, cây thư mục bên trái, danh sách bên phải. Bộ lọc và
 * thư mục đang mở nằm trên URL.
 */
export async function LibraryScreen({ query }: { query: SearchParams }) {
  const t = await getTranslations();
  const { actor, timeZone } = await getViewer();
  const view =
    query.view === "trash" || query.view === "favorite" ? query.view : "folder";
  const [tree, stats] = await Promise.all([
    listFolderTree(actor),
    libraryStats(actor),
  ]);
  const folders = serializable(tree.folders);
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const folderId =
    query.folder && byId.has(query.folder) ? query.folder : tree.rootId;
  const readOnly = false;
  const layout = parseLibraryLayout(
    (await cookies()).get(LIBRARY_LAYOUT_COOKIE)?.value,
  );

  return (
    <>
      {/* Realtime (ADR 0012): tải lại khi có thông báo liên quan. */}
      <LiveRouterRefresh topics={["documents"]} />
      <PageHeader
        title={t("m04LibraryTitle")}
        description={t("m04LibraryDescriptionText")}
        actions={
          view === "trash" ? null : (
            <LibraryActions
              folderId={folderId}
              folders={folders}
              readOnly={readOnly}
            />
          )
        }
      />
      <LibraryLayoutProvider initial={layout}>
        <LibraryDndProvider folders={folders} disabled={readOnly}>
          <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
            <FolderTree
              folders={folders}
              rootId={tree.rootId}
              activeFolderId={view === "folder" ? folderId : null}
              view={view}
              trashCount={stats.trashed}
              usage={stats.usage}
            />
            <div className="grid min-w-0 content-start gap-3">
              {view === "trash" ? (
                <TrashView
                  folders={folders}
                  timeZone={timeZone}
                  readOnly={readOnly}
                />
              ) : (
                <DocumentsView
                  query={query}
                  view={view}
                  folderId={folderId}
                  rootId={tree.rootId}
                  folders={folders}
                  timeZone={timeZone}
                  readOnly={readOnly}
                  empty={stats.documents === 0}
                />
              )}
            </div>
          </div>
        </LibraryDndProvider>
      </LibraryLayoutProvider>
    </>
  );
}

function folderTrail(folders: FolderView[], folderId: string) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const trail: FolderView[] = [];
  let current = byId.get(folderId);
  while (current && !current.isRoot) {
    trail.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return trail;
}

const DEFAULT_DIR: Record<SortKey, SortDir> = {
  updated: "desc",
  name: "asc",
  created: "desc",
  bytes: "desc",
};

/** Bỏ dấu, chữ thường: so khớp tên thư mục khi tìm kiếm. */
function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function subtreeIds(folders: FolderView[], rootId: string) {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders)
      if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) {
        ids.add(folder.id);
        grew = true;
      }
  }
  return ids;
}

async function DocumentsView({
  query,
  view,
  folderId,
  rootId,
  folders,
  timeZone,
  readOnly,
  empty,
}: {
  query: SearchParams;
  view: "folder" | "favorite";
  folderId: string;
  rootId: string;
  folders: FolderView[];
  timeZone: string;
  readOnly: boolean;
  empty: boolean;
}) {
  const t = await getTranslations();
  const { actor } = await getViewer();
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const format =
    query.format === "LINK" ||
    (formatGroups as readonly string[]).includes(query.format ?? "")
      ? query.format
      : undefined;
  const sort: SortKey = (SORTS as readonly string[]).includes(query.sort ?? "")
    ? (query.sort as SortKey)
    : "updated";
  const dir: SortDir =
    query.dir === "asc" || query.dir === "desc" ? query.dir : DEFAULT_DIR[sort];
  const shared =
    query.shared === "shared" || query.shared === "unshared"
      ? query.shared
      : undefined;
  const q = query.q?.trim().slice(0, 100) || undefined;
  const tag = query.tag || undefined;
  const list = await listDocuments(actor, {
    ...(view === "favorite" ? { favorite: "true" } : { folderId }),
    q,
    format,
    shared,
    tag,
    sort,
    dir,
    cursor: page > 1 ? String((page - 1) * PAGE_SIZE) : undefined,
    limit: PAGE_SIZE,
  });
  const rows = serializable(list.items);
  const filtered = Boolean(q || format || shared || tag);
  const trail = view === "folder" ? folderTrail(folders, folderId) : [];

  // Thư mục cùng cấp với tài liệu, luôn ở trên (như Google Drive). Bộ lọc
  // định dạng/chia sẻ/nhãn chỉ áp cho tài liệu nên khi đó ẩn thư mục.
  let folderRows: FolderView[] = [];
  if (page === 1 && !format && !shared && !tag) {
    if (view === "favorite")
      folderRows = folders.filter(
        (folder) => folder.favorite && !folder.isRoot,
      );
    else if (q) {
      const scope = subtreeIds(folders, folderId);
      const needle = fold(q);
      folderRows = folders.filter(
        (folder) =>
          !folder.isRoot &&
          folder.id !== folderId &&
          scope.has(folder.id) &&
          fold(folder.name).includes(needle),
      );
    } else
      folderRows = folders.filter((folder) => folder.parentId === folderId);
    if (view === "favorite" && q) {
      const needle = fold(q);
      folderRows = folderRows.filter((folder) =>
        fold(folder.name).includes(needle),
      );
    }
    const sign = dir === "asc" ? 1 : -1;
    folderRows = [...folderRows].sort((a, b) => {
      if (sort === "updated" || sort === "created") {
        const diff = Date.parse(a[`${sort}At`]) - Date.parse(b[`${sort}At`]);
        if (diff) return diff * sign;
      }
      const byName = a.name.localeCompare(b.name, undefined, {
        numeric: true,
        sensitivity: "base",
      });
      return sort === "name" ? byName * sign : byName;
    });
  }

  const params = {
    view: view === "favorite" ? "favorite" : undefined,
    folder: view === "folder" && folderId !== rootId ? folderId : undefined,
    q,
    format,
    shared,
    tag,
    sort: sort === "updated" ? undefined : sort,
    dir: dir === DEFAULT_DIR[sort] ? undefined : dir,
  };
  const href = (overrides: Partial<Record<keyof typeof params, string>>) => {
    const merged: Record<string, string | undefined> = {
      ...params,
      ...overrides,
    };
    const entries = Object.entries(merged).filter(
      (entry): entry is [string, string] => Boolean(entry[1]),
    );
    return entries.length
      ? `${LIBRARY_BASE}?${new URLSearchParams(entries)}`
      : LIBRARY_BASE;
  };
  const sortHref = (key: SortKey, nextDir: SortDir) =>
    href({
      sort: key === "updated" ? "" : key,
      dir: nextDir === DEFAULT_DIR[key] ? "" : nextDir,
    });
  const columnHref = (key: SortKey) =>
    sortHref(
      key,
      sort === key ? (dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[key],
    );
  const pageCount = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const formatLabel = (value: string) =>
    value === "LINK" ? t("m04LibraryLink") : t(`m04FormatGroup_${value}`);
  const shareLabel = (value: string) =>
    value === "shared"
      ? t("m04LibraryOnlyShared")
      : t("m04LibraryOnlyUnshared");
  const sortField = (key: SortKey) => t(`m04LibrarySortField_${key}`);

  return (
    <>
      {view === "favorite" ? (
        <h2 className="flex min-h-10 items-center px-2 text-lg font-semibold">
          {t("m04LibraryFavorites")}
        </h2>
      ) : (
        <FolderBreadcrumb
          label={t("m04LibraryBreadcrumb")}
          rootLabel={t("m04LibraryAll")}
          trail={trail}
          folders={folders}
          readOnly={readOnly}
        />
      )}
      <LibraryDropZone
        folderId={folderId}
        disabled={readOnly || view !== "folder"}
      >
        <DataPanel>
          <LibraryToolbar
            search={{
              label: t("m04LibrarySearch"),
              value: q,
              hidden: { ...params, q: undefined },
            }}
            clearHref={
              filtered
                ? href({ q: "", format: "", shared: "", tag: "" })
                : undefined
            }
            chips={[
              {
                label: t("m04LibraryFormat"),
                value: format ? formatLabel(format) : undefined,
                clearHref: href({ format: "" }),
                options: [...formatGroups, "LINK"].map((value) => ({
                  label: formatLabel(value),
                  href: href({ format: value }),
                  active: format === value,
                })),
              },
              {
                label: t("m04LibrarySharedFilter"),
                value: shared ? shareLabel(shared) : undefined,
                clearHref: href({ shared: "" }),
                options: (["shared", "unshared"] as const).map((value) => ({
                  label: shareLabel(value),
                  href: href({ shared: value }),
                  active: shared === value,
                })),
              },
              ...(tag
                ? [
                    {
                      label: t("m04LibraryTag"),
                      value: `#${tag}`,
                      clearHref: href({ tag: "" }),
                      options: [],
                    },
                  ]
                : []),
              {
                label: t("m04LibrarySort"),
                display: `${t("m04LibrarySort")}: ${sortField(sort)}`,
                options: SORTS.map((key) => ({
                  label: sortField(key),
                  href: sortHref(key, sort === key ? dir : DEFAULT_DIR[key]),
                  active: sort === key,
                })),
                extra: {
                  label: t("m04LibrarySortOrder"),
                  options: (["asc", "desc"] as const).map((value) => ({
                    label: t(`m04LibrarySortDir_${value}`),
                    href: sortHref(sort, value),
                    active: dir === value,
                  })),
                },
              },
            ]}
            end={<LayoutToggle />}
          />
          {q && view === "folder" ? (
            <p className="border-b px-4 py-2 text-xs text-muted-foreground">
              {t("m04LibrarySearchScope")}
            </p>
          ) : null}
          {rows.length || folderRows.length ? (
            <DocumentList
              rows={rows}
              folderRows={folderRows}
              folders={folders}
              timeZone={timeZone}
              readOnly={readOnly}
              showLocation={Boolean(q) || view === "favorite"}
              sort={{
                key: sort,
                dir,
                hrefs: {
                  name: columnHref("name"),
                  updated: columnHref("updated"),
                  bytes: columnHref("bytes"),
                },
              }}
            />
          ) : (
            <EmptyState
              mascot={filtered ? "thinking" : "empty"}
              title={
                filtered
                  ? t("m04LibraryNoMatch")
                  : view === "favorite"
                    ? t("m04LibraryNoFavorites")
                    : empty
                      ? t("m04LibraryEmptyTitle")
                      : t("m04LibraryFolderEmpty")
              }
              description={
                filtered
                  ? t("m04LibraryNoMatchHint")
                  : view === "favorite"
                    ? t("m04LibraryNoFavoritesHint")
                    : t("m04LibraryEmptyHint")
              }
            />
          )}
          {pageCount > 1 ? (
            <div className="border-t px-4 py-3">
              <ListPagination
                basePath={LIBRARY_BASE}
                params={params}
                page={page}
                pageCount={pageCount}
                total={list.total}
              />
            </div>
          ) : null}
        </DataPanel>
      </LibraryDropZone>
    </>
  );
}

async function TrashView({
  folders,
  timeZone,
  readOnly,
}: {
  folders: FolderView[];
  timeZone: string;
  readOnly: boolean;
}) {
  const t = await getTranslations();
  const { actor } = await getViewer();
  const trash = await listTrash(actor);
  return (
    <DataPanel
      title={t("m04LibraryTrash")}
      description={t("m04LibraryTrashDescription", {
        days: trash.retentionDays,
      })}
    >
      {trash.items.length ? (
        <TrashList
          rows={serializable(trash.items)}
          folders={folders}
          timeZone={timeZone}
          readOnly={readOnly}
        />
      ) : (
        <EmptyState
          mascot="empty"
          title={t("m04LibraryTrashEmpty")}
          description={t("m04LibraryTrashEmptyHint")}
        />
      )}
    </DataPanel>
  );
}
