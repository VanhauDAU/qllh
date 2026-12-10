"use client";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ChevronDown,
  ChevronUp,
  CircleAlert,
  CircleCheck,
  CloudUpload,
  LoaderCircle,
  X,
} from "lucide-react";
import {
  checkExtension,
  M04_SETTING_DEFAULTS,
  type FormatGroup,
  type UploadStatusView,
} from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Progress } from "@qllh/ui/components/progress";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { formatBytes, formatPercent } from "@/lib/format";
import { formatIcon } from "./format-meta";
import { useUploadReason } from "./upload-reason";
import {
  browserTransportDeps,
  precheckFile,
  UploadJob,
  type TransportDeps,
  type UploadOptions,
  type UploadSnapshot,
} from "./upload-transport";

/** Số tệp tối đa mỗi lần chọn và số tệp gửi cùng lúc (thiết kế 12.1, 5.5). */
export const UPLOAD_BATCH_MAX =
  M04_SETTING_DEFAULTS["storage.max_files_per_batch"];
export const UPLOAD_PARALLEL =
  M04_SETTING_DEFAULTS["storage.max_parallel_uploads"];

export type EnqueueOptions = UploadOptions & {
  /** Gọi khi tệp đã xác minh xong (`READY`). */
  onReady?: (result: UploadStatusView, file: File) => void;
};

export type UploadsApi = {
  /** Thêm tệp vào khay (≤ 20 mỗi lần); trả về id các dòng đã thêm. */
  enqueue: (files: File[] | FileList, options: EnqueueOptions) => string[];
  /** Tải một tệp và chờ kết quả: trạng thái `READY`, hoặc null khi bị từ chối/hủy. */
  upload: (
    file: File,
    options: UploadOptions,
  ) => Promise<UploadStatusView | null>;
  /** Còn tệp đang chờ hoặc đang gửi. */
  busy: boolean;
};

type TrayItem = {
  id: string;
  name: string;
  size: number;
  group: FormatGroup | null;
  snapshot: UploadSnapshot;
};

type Entry = {
  job: UploadJob | null;
  file: File;
  onReady?: EnqueueOptions["onReady"];
  settle?: (result: UploadStatusView | null) => void;
};

const UploadsContext = createContext<UploadsApi | null>(null);

export function useUploads() {
  const api = use(UploadsContext);
  if (!api)
    throw new Error("useUploads must be used inside <UploadTrayProvider>");
  return api;
}

let sequence = 0;
function nextId() {
  sequence += 1;
  return `upload-${Date.now().toString(36)}-${sequence}`;
}

function rejectedSnapshot(
  size: number,
  code: string,
  details?: Record<string, unknown>,
): UploadSnapshot {
  return {
    phase: "rejected",
    loaded: 0,
    total: size,
    code,
    details,
    uploadId: null,
    result: null,
  };
}

const ACTIVE = new Set(["queued", "uploading"]);

/**
 * Khay tải lên dùng chung của cổng giáo viên: gắn một lần ở layout nên vẫn
 * chạy khi chuyển trang. Mỗi lần ≤ 20 tệp, 3 tệp gửi cùng lúc; tệp sai định
 * dạng/quá lớn báo ngay, không gọi máy chủ.
 */
export function UploadTrayProvider({
  children,
  deps,
}: {
  children: React.ReactNode;
  /** Thay phụ thuộc mạng (test). */
  deps?: TransportDeps;
}) {
  const t = useTranslations();
  const [items, setItems] = useState<TrayItem[]>([]);
  const [open, setOpen] = useState(false);
  const entries = useRef(new Map<string, Entry>());
  const waiting = useRef<string[]>([]);
  const slots = useRef(new Set<string>());
  const depsRef = useRef<TransportDeps | null>(deps ?? null);

  const patch = useCallback((id: string, snapshot: UploadSnapshot) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, snapshot } : item)),
    );
  }, []);

  const pump = useCallback(() => {
    while (slots.current.size < UPLOAD_PARALLEL && waiting.current.length) {
      const id = waiting.current.shift()!;
      const entry = entries.current.get(id);
      if (!entry?.job) continue;
      slots.current.add(id);
      void entry.job.start().finally(() => {
        if (slots.current.delete(id)) pump();
      });
    }
  }, []);

  const handleUpdate = useCallback(
    (id: string, snapshot: UploadSnapshot) => {
      patch(id, snapshot);
      // Đã gửi xong byte: nhường chỗ cho tệp khác trong lúc chờ kiểm tra.
      if (snapshot.phase !== "uploading" && slots.current.delete(id)) pump();
      const entry = entries.current.get(id);
      if (!entry) return;
      if (snapshot.phase === "ready" && snapshot.result) {
        entry.onReady?.(snapshot.result, entry.file);
        entry.settle?.(snapshot.result);
        entry.settle = undefined;
      } else if (
        snapshot.phase === "rejected" ||
        snapshot.phase === "cancelled"
      ) {
        entry.settle?.(null);
        entry.settle = undefined;
      }
    },
    [patch, pump],
  );

  const add = useCallback(
    (
      files: File[],
      options: EnqueueOptions,
      settle?: Entry["settle"],
    ): string[] => {
      depsRef.current ??= browserTransportDeps();
      const added: TrayItem[] = [];
      for (const file of files) {
        const id = nextId();
        const check = precheckFile(file, options.purpose);
        const extension = checkExtension(file.name, options.purpose);
        if (!check.ok) {
          entries.current.set(id, { job: null, file });
          settle?.(null);
          added.push({
            id,
            name: file.name,
            size: file.size,
            group: extension.ok ? extension.group : null,
            snapshot: rejectedSnapshot(file.size, check.code, check.details),
          });
          continue;
        }
        const job = new UploadJob(
          file,
          { purpose: options.purpose, context: options.context },
          depsRef.current,
          (snapshot) => handleUpdate(id, snapshot),
        );
        entries.current.set(id, {
          job,
          file,
          onReady: options.onReady,
          settle,
        });
        waiting.current.push(id);
        added.push({
          id,
          name: file.name,
          size: file.size,
          group: check.group,
          snapshot: job.state,
        });
      }
      setItems((current) => [...current, ...added]);
      setOpen(true);
      queueMicrotask(pump);
      return added.map((item) => item.id);
    },
    [handleUpdate, pump],
  );

  const enqueue = useCallback(
    (list: File[] | FileList, options: EnqueueOptions) => {
      const files = Array.from(list);
      if (files.length > UPLOAD_BATCH_MAX)
        toast.warning(
          t("m04UploadBatchLimit", {
            max: UPLOAD_BATCH_MAX,
            count: files.length - UPLOAD_BATCH_MAX,
          }),
        );
      return add(files.slice(0, UPLOAD_BATCH_MAX), options);
    },
    [add, t],
  );

  const upload = useCallback(
    (file: File, options: UploadOptions) =>
      new Promise<UploadStatusView | null>((resolve) => {
        add([file], options, resolve);
      }),
    [add],
  );

  const retry = useCallback(
    (id: string) => {
      const job = entries.current.get(id)?.job;
      if (!job) return;
      const { phase, stalled } = job.state;
      if (!(phase === "failed" || (phase === "processing" && stalled))) return;
      setItems((current) =>
        current.map((item) =>
          item.id === id
            ? {
                ...item,
                snapshot: {
                  ...item.snapshot,
                  phase: "queued",
                  code: null,
                  stalled: false,
                  serverRetrying: false,
                },
              }
            : item,
        ),
      );
      waiting.current.push(id);
      pump();
    },
    [pump],
  );

  const cancel = useCallback((id: string) => {
    waiting.current = waiting.current.filter((item) => item !== id);
    const job = entries.current.get(id)?.job;
    void job?.cancel();
  }, []);

  const remove = useCallback(
    (id: string) => {
      const entry = entries.current.get(id);
      if (entry?.job && entry.job.state.phase === "failed") cancel(id);
      entry?.settle?.(null);
      entries.current.delete(id);
      setItems((current) => current.filter((item) => item.id !== id));
    },
    [cancel],
  );

  const busy = items.some((item) => ACTIVE.has(item.snapshot.phase));

  // Cảnh báo khi đóng/tải lại tab lúc còn tệp chưa gửi xong.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = t("m04UploadLeaveWarning");
      return t("m04UploadLeaveWarning");
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, t]);

  const api = useMemo<UploadsApi>(
    () => ({ enqueue, upload, busy }),
    [enqueue, upload, busy],
  );

  const close = useCallback(() => {
    for (const item of items)
      if (
        !ACTIVE.has(item.snapshot.phase) &&
        item.snapshot.phase !== "processing"
      )
        entries.current.delete(item.id);
    setItems((current) =>
      current.filter(
        (item) =>
          ACTIVE.has(item.snapshot.phase) ||
          item.snapshot.phase === "processing",
      ),
    );
    setOpen(false);
  }, [items]);

  return (
    <UploadsContext value={api}>
      {children}
      {open && items.length ? (
        <UploadTray
          items={items}
          onCancel={cancel}
          onRetry={retry}
          onRemove={remove}
          onClose={close}
        />
      ) : null}
    </UploadsContext>
  );
}

function StatusLine({ item }: { item: TrayItem }) {
  const t = useTranslations();
  const locale = useLocale();
  const reason = useUploadReason();
  const { snapshot } = item;
  switch (snapshot.phase) {
    case "queued":
      return <>{t("m04UploadStatusWaiting")}</>;
    case "uploading":
      return (
        <>
          {snapshot.total > 0
            ? t("m04UploadStatusUploadingPercent", {
                percent: formatPercent(
                  Math.min(1, snapshot.loaded / snapshot.total),
                  locale,
                ),
              })
            : t("m04UploadStatusUploading")}
        </>
      );
    case "processing":
      return (
        <>
          {snapshot.stalled
            ? t("m04UploadStatusStillChecking")
            : t("m04UploadStatusChecking")}
        </>
      );
    case "ready":
      return <>{t("m04UploadStatusReady")}</>;
    case "rejected":
      return (
        <>
          {t("m04UploadStatusRejected", {
            reason: reason(snapshot.code, snapshot.details),
          })}
        </>
      );
    case "failed":
      return (
        <>
          {snapshot.serverRetrying
            ? t("m04UploadStatusServerRetrying")
            : t("m04UploadStatusFailed", {
                reason: reason(snapshot.code, snapshot.details),
              })}
        </>
      );
    default:
      return <>{t("m04UploadStatusCancelled")}</>;
  }
}

function StatusIcon({ phase }: { phase: UploadSnapshot["phase"] }) {
  if (phase === "ready")
    return <CircleCheck aria-hidden className="size-4 shrink-0 text-primary" />;
  if (phase === "rejected" || phase === "failed")
    return (
      <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />
    );
  if (phase === "uploading" || phase === "processing")
    return (
      <LoaderCircle
        aria-hidden
        className="size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
      />
    );
  return null;
}

function TrayRow({
  item,
  onCancel,
  onRetry,
  onRemove,
}: {
  item: TrayItem;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const { snapshot } = item;
  const Icon = formatIcon(item.group);
  const canCancel =
    snapshot.phase === "queued" ||
    snapshot.phase === "uploading" ||
    (snapshot.phase === "processing" && !snapshot.result);
  const canRetry =
    snapshot.phase === "failed" ||
    (snapshot.phase === "processing" && snapshot.stalled);
  const finished =
    snapshot.phase === "ready" ||
    snapshot.phase === "rejected" ||
    snapshot.phase === "cancelled" ||
    snapshot.phase === "failed";
  const problem = snapshot.phase === "rejected" || snapshot.phase === "failed";
  const progress =
    snapshot.phase === "uploading" && snapshot.total > 0
      ? Math.min(100, (snapshot.loaded / snapshot.total) * 100)
      : snapshot.phase === "processing"
        ? null
        : undefined;

  return (
    <li className="grid gap-2 px-3 py-2.5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon aria-hidden className="size-4" />
        </span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p className="truncate text-sm font-medium" title={item.name}>
            {item.name}
          </p>
          <p
            className={cn(
              "flex items-start gap-1.5 text-xs",
              problem ? "text-destructive" : "text-muted-foreground",
              snapshot.phase === "ready" && "text-primary",
            )}
          >
            <StatusIcon phase={snapshot.phase} />
            <span className="min-w-0">
              <span className="tabular-nums">
                {formatBytes(item.size, locale)}
              </span>
              {" · "}
              <StatusLine item={item} />
            </span>
          </p>
          {progress !== undefined ? (
            <Progress
              value={progress}
              aria-label={item.name}
              className="mt-1.5"
            />
          ) : null}
        </div>
        <div className="-mr-1 flex shrink-0 items-center gap-0.5">
          {canRetry ? (
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 md:min-h-8"
              aria-label={t("m04TrayRetryFile", { name: item.name })}
              onClick={() => onRetry(item.id)}
            >
              {t("m04TrayRetry")}
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 text-muted-foreground md:min-h-8"
              aria-label={t("m04TrayCancelFile", { name: item.name })}
              onClick={() => onCancel(item.id)}
            >
              {t("m04TrayCancel")}
            </Button>
          ) : finished ? (
            <Button
              variant="ghost"
              size="icon"
              className="size-11 text-muted-foreground md:size-8"
              aria-label={t("m04TrayRemoveFile", { name: item.name })}
              title={t("m04TrayRemoveFile", { name: item.name })}
              onClick={() => onRemove(item.id)}
            >
              <X aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/**
 * Khay nổi: góc dưới phải trên máy tính, thanh dưới cùng (trên thanh điều
 * hướng) trên điện thoại. Mặc định thu gọn trên điện thoại để không che nội dung.
 */
function UploadTray({
  items,
  onCancel,
  onRetry,
  onRemove,
  onClose,
}: {
  items: TrayItem[];
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const [expanded, setExpanded] = useState(
    () =>
      typeof window === "undefined" ||
      !window.matchMedia?.("(max-width: 767px)").matches,
  );
  const total = items.length;
  const done = items.filter((item) =>
    ["ready", "rejected", "cancelled", "failed"].includes(item.snapshot.phase),
  ).length;
  const issues = items.filter(
    (item) =>
      item.snapshot.phase === "rejected" || item.snapshot.phase === "failed",
  ).length;
  const running = items.some(
    (item) =>
      ACTIVE.has(item.snapshot.phase) || item.snapshot.phase === "processing",
  );
  const listId = "m04-upload-tray-list";

  return (
    <section
      aria-label={t("m04TrayTitle")}
      className="fixed inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/5 md:inset-x-auto md:right-4 md:bottom-4 md:w-96 print:hidden"
    >
      <header className="flex items-center gap-2 border-b bg-muted/40 py-1 pr-1 pl-3">
        <CloudUpload aria-hidden className="size-4 shrink-0 text-primary" />
        <p
          className="min-w-0 flex-1 truncate text-sm font-medium"
          aria-live="polite"
        >
          {running
            ? t("m04TraySummaryActive", { done, total })
            : t("m04TraySummaryDone", { total })}
          {issues ? (
            <span className="text-destructive">
              {" · "}
              {t("m04TraySummaryIssues", { count: issues })}
            </span>
          ) : null}
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 md:size-8"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-label={expanded ? t("m04TrayCollapse") : t("m04TrayExpand")}
          title={expanded ? t("m04TrayCollapse") : t("m04TrayExpand")}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
        </Button>
        {running ? null : (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 md:size-8"
            aria-label={t("m04TrayClose")}
            title={t("m04TrayClose")}
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        )}
      </header>
      {expanded ? (
        <ul
          id={listId}
          className="max-h-[45dvh] divide-y overflow-y-auto overscroll-contain md:max-h-[60vh]"
        >
          {items.map((item) => (
            <TrayRow
              key={item.id}
              item={item}
              onCancel={onCancel}
              onRetry={onRetry}
              onRemove={onRemove}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
