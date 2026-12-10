import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight, Folder } from "lucide-react";
import { formatGroups } from "@qllh/domain";
import {
  libraryStats,
  listDocuments,
  listFolderTree,
  listTrash,
} from "@qllh/services";
import type { SearchParams } from "@/features/portals/admin/types";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { FilterBar } from "@/features/portals/shared/filter-bar";
import { ListPagination } from "@/features/portals/shared/list-pagination";
import { PageHeader } from "@/features/portals/shared/page-header";
import { getViewer } from "@/features/portals/shared/viewer";
import { QuotaMeter } from "../shared/quota-meter";
import { DocumentList } from "./document-list";
import { FOLDER_DOT, FolderTree } from "./folder-tree";
import { LibraryActions, LibraryDropZone } from "./library-actions";
import { LIBRARY_BASE } from "./library-parts";
import { TrashList } from "./trash-list";
import { serializable, type FolderView } from "./types";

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

  return (
    <>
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
      {stats.usage ? (
        <QuotaMeter
          variant="compact"
          usedBytes={stats.usage.usedBytes}
          reservedBytes={stats.usage.reservedBytes}
          limitBytes={stats.usage.limitBytes}
        />
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <FolderTree
          folders={folders}
          rootId={tree.rootId}
          activeFolderId={view === "folder" ? folderId : null}
          view={view}
          trashCount={stats.trashed}
        />
        <div className="grid min-w-0 content-start gap-4">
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
  const sort = (SORTS as readonly string[]).includes(query.sort ?? "")
    ? (query.sort as (typeof SORTS)[number])
    : "updated";
  const shared =
    query.shared === "shared" || query.shared === "unshared"
      ? query.shared
      : undefined;
  const q = query.q?.trim().slice(0, 100) || undefined;
  const list = await listDocuments(actor, {
    ...(view === "favorite" ? { favorite: "true" } : { folderId }),
    q,
    format,
    shared,
    tag: query.tag || undefined,
    sort,
    dir: sort === "name" ? "asc" : "desc",
    cursor: page > 1 ? String((page - 1) * PAGE_SIZE) : undefined,
    limit: PAGE_SIZE,
  });
  const rows = serializable(list.items);
  const filtered = Boolean(q || format || shared || query.tag);
  const trail = view === "folder" ? folderTrail(folders, folderId) : [];
  const children =
    view === "folder" && !q
      ? folders.filter((folder) => folder.parentId === folderId)
      : [];
  const params = {
    view: view === "favorite" ? "favorite" : undefined,
    folder: view === "folder" && folderId !== rootId ? folderId : undefined,
    q,
    format,
    shared,
    tag: query.tag,
    sort: sort === "updated" ? undefined : sort,
  };
  const pageCount = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  return (
    <>
      <nav
        aria-label={t("m04LibraryBreadcrumb")}
        className="flex min-h-8 flex-wrap items-center gap-1 text-sm"
      >
        {view === "favorite" ? (
          <span className="font-medium">{t("m04LibraryFavorites")}</span>
        ) : (
          <>
            <Link
              href={LIBRARY_BASE}
              className={
                trail.length
                  ? "text-muted-foreground hover:text-foreground hover:underline"
                  : "font-medium"
              }
              aria-current={trail.length ? undefined : "page"}
            >
              {t("m04LibraryAll")}
            </Link>
            {trail.map((folder, index) => (
              <span key={folder.id} className="flex items-center gap-1">
                <ChevronRight
                  aria-hidden
                  className="size-4 text-muted-foreground"
                />
                {index === trail.length - 1 ? (
                  <span aria-current="page" className="font-medium">
                    {folder.name}
                  </span>
                ) : (
                  <Link
                    href={`${LIBRARY_BASE}?folder=${encodeURIComponent(folder.id)}`}
                    className="text-muted-foreground hover:text-foreground hover:underline"
                  >
                    {folder.name}
                  </Link>
                )}
              </span>
            ))}
          </>
        )}
      </nav>
      {children.length ? (
        <ul
          aria-label={t("m04LibrarySubfolders")}
          className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2"
        >
          {children.map((folder) => (
            <li key={folder.id}>
              <Link
                href={`${LIBRARY_BASE}?folder=${encodeURIComponent(folder.id)}`}
                className="flex min-h-12 items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm transition-colors hover:bg-muted"
              >
                <Folder
                  aria-hidden
                  className={`size-5 shrink-0 ${FOLDER_DOT[folder.color ?? ""] ?? "text-muted-foreground"}`}
                />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {folder.name}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {folder.documentCount}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <LibraryDropZone
        folderId={folderId}
        disabled={readOnly || view !== "folder"}
      >
        <DataPanel>
          <FilterBar
            basePath={LIBRARY_BASE}
            hidden={{
              view: params.view,
              folder: params.folder,
            }}
            fields={[
              {
                type: "search",
                name: "q",
                label: t("m04LibrarySearch"),
                value: q,
              },
              {
                type: "select",
                name: "format",
                label: t("m04LibraryFormat"),
                value: format,
                options: [
                  { value: "", label: t("m04LibraryAllFormats") },
                  ...formatGroups.map((group) => ({
                    value: group,
                    label: t(`m04FormatGroup_${group}`),
                  })),
                  { value: "LINK", label: t("m04LibraryLink") },
                ],
              },
              {
                type: "select",
                name: "shared",
                label: t("m04LibrarySharedFilter"),
                value: shared,
                options: [
                  { value: "", label: t("m04LibraryAllShare") },
                  { value: "shared", label: t("m04LibraryOnlyShared") },
                  { value: "unshared", label: t("m04LibraryOnlyUnshared") },
                ],
              },
              {
                type: "select",
                name: "sort",
                label: t("m04LibrarySort"),
                value: sort === "updated" ? undefined : sort,
                options: SORTS.map((value) => ({
                  value: value === "updated" ? "" : value,
                  label: t(`m04LibrarySort_${value}`),
                })),
              },
            ]}
          />
          {q && view === "folder" ? (
            <p className="border-b px-4 py-2 text-xs text-muted-foreground">
              {t("m04LibrarySearchScope")}
            </p>
          ) : null}
          {rows.length ? (
            <DocumentList
              rows={rows}
              folders={folders}
              timeZone={timeZone}
              readOnly={readOnly}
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
