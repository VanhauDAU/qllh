"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@qllh/ui/components/alert-dialog";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type { FolderView } from "./types";

/**
 * Kéo thả kiểu Google Drive trong Kho tài liệu (thiết kế 12.2): kéo tài liệu
 * hoặc thư mục thả vào thư mục ở danh sách, cây bên trái hay đường dẫn phía
 * trên để di chuyển. Dùng HTML5 drag-and-drop gốc (không thêm thư viện), gọi
 * đúng API di chuyển sẵn có nên quyền/RLS do máy chủ kiểm. Bàn phím và điện
 * thoại dùng mục "Di chuyển" trong menu.
 */

/** Kiểu dữ liệu riêng: không lẫn với kéo tệp từ máy (`Files`) để tải lên. */
const MIME = "application/x-qllh-library";

/** Toast có nút Hoàn tác hiện lâu hơn mặc định (4 giây) để kịp bấm. */
const UNDO_MS = 10_000;

type DocItem = { id: string; name: string; folderId: string };

export type DragPayload =
  | { kind: "documents"; items: DocItem[] }
  | { kind: "folder"; folder: FolderView };

type Pending = { payload: DragPayload; targetId: string } | null;

type DndValue = {
  enabled: boolean;
  /** Đang kéo gì (null khi không kéo). */
  dragging: DragPayload | null;
  /** Thư mục đang được rê lên. */
  overId: string | null;
  /** Mục đang chờ máy chủ di chuyển xong (làm mờ trên giao diện). */
  isMoving: (id: string) => boolean;
  canDrop: (targetId: string) => boolean;
  dragProps: (payload: DragPayload) => React.HTMLAttributes<HTMLElement> & {
    draggable?: boolean;
  };
  dropProps: (targetId: string) => React.HTMLAttributes<HTMLElement>;
};

const DndContext = createContext<DndValue | null>(null);

const NOOP: DndValue = {
  enabled: false,
  dragging: null,
  overId: null,
  isMoving: () => false,
  canDrop: () => false,
  dragProps: () => ({}),
  dropProps: () => ({}),
};

/** Dùng ngoài provider (ví dụ trang khác) thì kéo thả tắt. */
export function useLibraryDnd() {
  return useContext(DndContext) ?? NOOP;
}

function descendants(folders: FolderView[], rootId: string) {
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

/** Ảnh kéo gọn ("3 tài liệu", tên thư mục) thay cho ảnh chụp cả dòng. */
function setDragChip(event: React.DragEvent, label: string) {
  const chip = document.createElement("div");
  chip.textContent = label;
  Object.assign(chip.style, {
    position: "fixed",
    top: "-1000px",
    left: "-1000px",
    padding: "6px 12px",
    borderRadius: "9999px",
    font: "500 13px/1.4 system-ui, sans-serif",
    background: "var(--primary)",
    color: "var(--primary-foreground)",
    boxShadow: "0 4px 12px rgb(0 0 0 / 0.18)",
    maxWidth: "260px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  });
  document.body.appendChild(chip);
  event.dataTransfer.setDragImage(chip, 14, 14);
  setTimeout(() => chip.remove(), 0);
}

export function LibraryDndProvider({
  folders,
  disabled,
  children,
}: {
  folders: FolderView[];
  disabled: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const [, startTransition] = useTransition();
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [moving, setMoving] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<Pending>(null);
  // Sự kiện kéo đến dồn dập: đọc payload qua ref để khỏi chờ render.
  const draggingRef = useRef<DragPayload | null>(null);
  const byId = useMemo(
    () => new Map(folders.map((folder) => [folder.id, folder])),
    [folders],
  );
  const folderName = useCallback(
    (id: string) => {
      const folder = byId.get(id);
      return !folder || folder.isRoot ? t("m04LibraryAll") : folder.name;
    },
    [byId, t],
  );

  const canDropPayload = useCallback(
    (payload: DragPayload | null, targetId: string) => {
      if (!payload || !byId.has(targetId)) return false;
      if (payload.kind === "documents")
        return payload.items.some((item) => item.folderId !== targetId);
      const { folder } = payload;
      if (folder.parentId === targetId) return false;
      return !descendants(folders, folder.id).has(targetId);
    },
    [byId, folders],
  );

  /** Làm mới dữ liệu rồi mới bỏ trạng thái "đang di chuyển" (cùng transition). */
  const settle = useCallback(
    (ids: string[]) =>
      startTransition(() => {
        router.refresh();
        setMoving((prev) => {
          const next = new Set(prev);
          for (const id of ids) next.delete(id);
          return next;
        });
      }),
    [router],
  );

  /** Di chuyển tài liệu theo nhóm thư mục đích; trả về id đã chuyển được. */
  const moveDocuments = useCallback(async (ids: string[], folderId: string) => {
    const result = await apiRequest<{
      results: Array<{ id: string; ok: boolean; code?: string }>;
    }>("/api/m04/documents/bulk", {
      body: { action: "move", documentIds: ids, folderId },
    });
    if (!result.ok) return { moved: [] as string[], error: result.code };
    const failed = result.data.results.find((row) => !row.ok);
    return {
      moved: result.data.results.filter((row) => row.ok).map((row) => row.id),
      error: failed?.code,
    };
  }, []);

  const perform = useCallback(
    async (payload: DragPayload, targetId: string) => {
      const target = folderName(targetId);
      if (payload.kind === "documents") {
        const items = payload.items.filter(
          (item) => item.folderId !== targetId,
        );
        const ids = items.map((item) => item.id);
        setMoving((prev) => new Set([...prev, ...ids]));
        const loading = toast.loading(t("m04LibraryDndMoving"));
        const { moved, error } = await moveDocuments(ids, targetId);
        toast.dismiss(loading);
        if (error && !moved.length) {
          toast.error(errorText(error));
          return settle(ids);
        }
        if (error)
          toast.error(
            t("m04LibraryDndPartial", {
              ok: moved.length,
              failed: ids.length - moved.length,
              reason: errorText(error),
            }),
          );
        const origin = new Map(items.map((item) => [item.id, item.folderId]));
        const undo = async () => {
          const groups = new Map<string, string[]>();
          for (const id of moved) {
            const from = origin.get(id)!;
            groups.set(from, [...(groups.get(from) ?? []), id]);
          }
          let undoError: string | undefined;
          for (const [from, group] of groups) {
            const back = await moveDocuments(group, from);
            undoError ??= back.error;
          }
          if (undoError) toast.error(errorText(undoError));
          else toast.success(t("m04LibraryDndUndone"));
          settle([]);
        };
        toast.success(
          moved.length === 1
            ? t("m04LibraryDndMovedOne", {
                name: items.find((item) => item.id === moved[0])?.name ?? "",
                target,
              })
            : t("m04LibraryDndMovedMany", { count: moved.length, target }),
          {
            duration: UNDO_MS,
            action: {
              label: t("m04LibraryDndUndo"),
              onClick: () => void undo(),
            },
          },
        );
        return settle(ids);
      }

      const { folder } = payload;
      const from = folder.parentId;
      setMoving((prev) => new Set([...prev, folder.id]));
      const loading = toast.loading(t("m04LibraryDndMoving"));
      const result = await apiRequest<{ id: string; version: number }>(
        `/api/m04/folders/${folder.id}/move`,
        { body: { parentId: targetId, expectedVersion: folder.version } },
      );
      toast.dismiss(loading);
      if (!result.ok) {
        toast.error(errorText(result.code));
        return settle([folder.id]);
      }
      toast.success(
        t("m04LibraryDndMovedOne", { name: folder.name, target }),
        from
          ? {
              duration: UNDO_MS,
              action: {
                label: t("m04LibraryDndUndo"),
                onClick: () =>
                  void apiRequest(`/api/m04/folders/${folder.id}/move`, {
                    body: {
                      parentId: from,
                      expectedVersion: result.data.version,
                    },
                  }).then((back) => {
                    if (back.ok) toast.success(t("m04LibraryDndUndone"));
                    else toast.error(errorText(back.code));
                    settle([]);
                  }),
              },
            }
          : undefined,
      );
      settle([folder.id]);
    },
    [errorText, folderName, moveDocuments, settle, t],
  );

  const end = useCallback(() => {
    draggingRef.current = null;
    setDragging(null);
    setOverId(null);
  }, []);

  const value = useMemo<DndValue>(() => {
    if (disabled) return NOOP;
    return {
      enabled: true,
      dragging,
      overId,
      isMoving: (id) => moving.has(id),
      canDrop: (targetId) => canDropPayload(dragging, targetId),
      dragProps: (payload) => ({
        draggable: true,
        onDragStart: (event) => {
          event.stopPropagation();
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData(MIME, "1");
          setDragChip(
            event,
            payload.kind === "folder"
              ? payload.folder.name
              : payload.items.length === 1
                ? payload.items[0]!.name
                : t("m04LibraryDndCount", { count: payload.items.length }),
          );
          draggingRef.current = payload;
          setDragging(payload);
        },
        onDragEnd: end,
      }),
      dropProps: (targetId) => {
        const accept = (event: React.DragEvent) => {
          if (!event.dataTransfer.types.includes(MIME)) return false;
          if (!canDropPayload(draggingRef.current, targetId)) {
            event.dataTransfer.dropEffect = "none";
            return false;
          }
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "move";
          return true;
        };
        return {
          onDragEnter: (event) => {
            if (accept(event)) setOverId(targetId);
          },
          onDragOver: (event) => {
            if (accept(event) && overId !== targetId) setOverId(targetId);
          },
          onDragLeave: (event) => {
            if (
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            )
              setOverId((current) => (current === targetId ? null : current));
          },
          onDrop: (event) => {
            const payload = draggingRef.current;
            if (!accept(event) || !payload) return;
            end();
            // Thiết kế 12.2: kéo nhiều tài liệu thì hỏi lại trước khi chuyển.
            if (payload.kind === "documents" && payload.items.length > 1)
              setConfirm({ payload, targetId });
            else void perform(payload, targetId);
          },
        };
      },
    };
  }, [canDropPayload, disabled, dragging, end, moving, overId, perform, t]);

  const confirmCount =
    confirm?.payload.kind === "documents"
      ? confirm.payload.items.filter(
          (item) => item.folderId !== confirm.targetId,
        ).length
      : 0;

  return (
    <DndContext.Provider value={value}>
      {children}
      {value.dragging ? (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg"
        >
          {t("m04LibraryDndHint")}
        </div>
      ) : null}
      <AlertDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => (open ? undefined : setConfirm(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("m04LibraryDndConfirmTitle", {
                count: confirmCount,
                target: confirm ? folderName(confirm.targetId) : "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("m04LibraryDndConfirmHint")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("actionCancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirm) void perform(confirm.payload, confirm.targetId);
                setConfirm(null);
              }}
            >
              {t("m04LibraryMoveHere")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext.Provider>
  );
}
