"use client";

import { useMemo, useState } from "react";
import {
  ChevronDown,
  Download,
  Eye,
  Paperclip,
  Printer,
  Search,
} from "lucide-react";
import { Input } from "@qllh/ui/components/input";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { RichTextView } from "@qllh/ui/components/rich-text/rich-text-view";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader } from "@/features/mascot";
import { useJournalDate, useJournalText } from "./text";
import { FilePreview } from "@/features/m04/shared/file-preview";
import { formatBytes } from "@/lib/format";
import { useLocale } from "next-intl";
import { cn } from "@qllh/ui/lib/utils";
import type { FormatGroup } from "@qllh/domain";
import "./journal-print.css";

type StudentJournal = {
  journalId: string;
  lessonId: string;
  code: string;
  lessonCode: string;
  lessonStartsAt: string;
  lessonTimezone: string;
  title: string;
  summary: string | null;
  searchText: string;
  objectives: string | null;
  body: Parameters<typeof RichTextView>[0]["content"];
  vocabulary: Array<{
    key: string;
    hanzi: string;
    pinyin: string | null;
    meaning: string | null;
  }>;
  grammar: Array<{
    key: string;
    title: string;
    structure: string | null;
    explanation: string | null;
    examples: Array<{ text: string; meaning: string | null }>;
  }>;
  attachments: Array<{
    id: string;
    title: string;
    kind: "DOCUMENT" | "VOCAB_AUDIO";
    vocabKey: string | null;
    assetId: string | null;
    formatGroup: FormatGroup | null;
    bytes: number | null;
    allowDownload: boolean;
  }>;
};

type LessonDocument = {
  shareId: string;
  title: string;
  kind: "FILE" | "LINK";
  group: FormatGroup | "LINK" | null;
  allowDownload: boolean;
  externalUrl: string | null;
  lessonIds: string[];
};

export function StudentJournalTab({ membershipId }: { membershipId: string }) {
  const t = useJournalText();
  const date = useJournalDate();
  const locale = useLocale();
  const [q, setQ] = useState("");
  // null = chưa chọn: nhật ký mới nhất mở sẵn; "" = người dùng đã thu gọn hết.
  const [opened, setOpened] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    row: StudentJournal;
    attachment: StudentJournal["attachments"][number];
  } | null>(null);
  const [documentPreview, setDocumentPreview] = useState<LessonDocument | null>(
    null,
  );
  const fileHref = (row: StudentJournal, assetId: string) =>
    `/api/m04/me/journals/${encodeURIComponent(row.journalId)}/files/${encodeURIComponent(assetId)}?membershipId=${encodeURIComponent(membershipId)}`;
  const query = useApiQuery<StudentJournal[]>(
    `/api/m04/me/journals?membershipId=${encodeURIComponent(membershipId)}`,
  );
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["journal"], () => query.refetch());
  const lessonDocuments = useApiQuery<{ items: LessonDocument[] }>(
    `/api/m04/me/documents?membershipId=${encodeURIComponent(membershipId)}`,
  );
  const shareHref = (item: LessonDocument, download = false) =>
    `/api/m04/me/shares/${encodeURIComponent(item.shareId)}/file?membershipId=${encodeURIComponent(membershipId)}${download ? "&download=1" : ""}`;
  // Buổi mới nhất lên trên.
  const sorted = useMemo(
    () =>
      [...(query.data ?? [])].sort(
        (a, b) =>
          new Date(b.lessonStartsAt).getTime() -
          new Date(a.lessonStartsAt).getTime(),
      ),
    [query.data],
  );
  if (query.isPending) return <MascotLoader active />;
  if (query.isError)
    return (
      <EmptyState
        title={t("error")}
        description={
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t("retry")}
          </Button>
        }
      />
    );
  const term = q.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
  const rows = sorted.filter((row) => row.searchText.includes(term));
  const latestId = sorted[0]?.journalId;
  const openId = opened ?? latestId;
  const tile = (value: string, timeZone: string, options: object) =>
    new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(
      new Date(value),
    );

  return (
    <DataPanel
      title={t("title")}
      description={
        sorted.length
          ? t("journalCount").replace("{count}", String(sorted.length))
          : undefined
      }
    >
      {sorted.length ? (
        <div className="border-b p-3">
          <label className="relative block">
            <span className="sr-only">{t("search")}</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder={t("search")}
              className="min-h-11 pl-9"
            />
          </label>
        </div>
      ) : null}
      {!rows.length ? (
        <EmptyState
          title={q ? t("noResults") : t("studentEmpty")}
          mascot={q ? "thinking" : "empty"}
        />
      ) : (
        <ol className="grid gap-3 p-3 sm:p-4">
          {rows.map((row) => {
            const open = openId === row.journalId;
            const documents = row.attachments.filter(
              (item) => item.kind === "DOCUMENT",
            );
            const lessonItems = (lessonDocuments.data?.items ?? []).filter(
              (item) => item.lessonIds.includes(row.lessonId),
            );
            const meta = [
              row.lessonCode,
              date(row.lessonStartsAt, false, row.lessonTimezone),
              row.vocabulary.length
                ? t("vocabCount").replace(
                    "{count}",
                    String(row.vocabulary.length),
                  )
                : null,
              row.grammar.length
                ? t("grammarCount").replace(
                    "{count}",
                    String(row.grammar.length),
                  )
                : null,
              documents.length + lessonItems.length
                ? t("attachmentCount").replace(
                    "{count}",
                    String(documents.length + lessonItems.length),
                  )
                : null,
            ].filter(Boolean);
            return (
              <li
                key={row.journalId}
                className={cn(
                  "overflow-hidden rounded-xl border bg-card transition-colors",
                  open && "border-primary/30",
                )}
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpened(open ? "" : row.journalId)}
                  className="flex w-full items-center gap-3 px-3 py-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 sm:px-4"
                >
                  <span
                    className={cn(
                      "grid w-12 shrink-0 justify-items-center rounded-lg border py-1 leading-none whitespace-nowrap",
                      open
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-background",
                    )}
                  >
                    <span
                      className={cn(
                        "text-[10px] font-medium uppercase",
                        !open && "text-muted-foreground",
                      )}
                    >
                      {tile(row.lessonStartsAt, row.lessonTimezone, {
                        weekday: "short",
                      })}
                    </span>
                    <span className="mt-0.5 text-lg font-semibold tabular-nums">
                      {tile(row.lessonStartsAt, row.lessonTimezone, {
                        day: "numeric",
                      })}
                    </span>
                  </span>
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-semibold">
                        {row.title}
                      </span>
                      {row.journalId === latestId ? (
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          {t("latest")}
                        </span>
                      ) : null}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {meta.join(" · ")}
                    </span>
                    {row.summary && !open ? (
                      <span className="line-clamp-1 text-sm text-foreground/80">
                        {row.summary}
                      </span>
                    ) : null}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className={cn(
                      "size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                      open && "rotate-180 text-primary",
                    )}
                  />
                </button>
                {open && (
                  <article
                    data-journal-print
                    className="grid gap-5 border-t px-4 py-4 sm:pr-5 sm:pl-[4.75rem] print:border-0 print:p-0"
                  >
                    {row.summary ? (
                      <p className="text-sm text-foreground/90">
                        {row.summary}
                      </p>
                    ) : null}
                    {row.objectives && (
                      <Section title={t("objectives")}>
                        <p className="text-sm whitespace-pre-wrap">
                          {row.objectives}
                        </p>
                      </Section>
                    )}
                    {hasContent(row.body) ? (
                      <Section title={t("content")}>
                        <RichTextView
                          content={row.body}
                          resolveImageSrc={(imageId) => fileHref(row, imageId)}
                        />
                      </Section>
                    ) : null}
                    {row.vocabulary.length > 0 && (
                      <Section title={t("vocabulary")}>
                        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {row.vocabulary.map((item) => {
                            const audio = row.attachments.find(
                              (attachment) =>
                                attachment.kind === "VOCAB_AUDIO" &&
                                attachment.vocabKey === item.key,
                            );
                            return (
                              <li
                                key={item.key}
                                className="grid gap-0.5 rounded-lg border px-3 py-2"
                              >
                                <span className="flex items-baseline gap-2">
                                  <span className="text-xl font-semibold">
                                    {item.hanzi}
                                  </span>
                                  {item.pinyin ? (
                                    <span className="text-sm text-primary">
                                      {item.pinyin}
                                    </span>
                                  ) : null}
                                </span>
                                {item.meaning ? (
                                  <span className="text-sm text-muted-foreground">
                                    {item.meaning}
                                  </span>
                                ) : null}
                                {audio?.assetId ? (
                                  <audio
                                    controls
                                    preload="none"
                                    className="mt-1 h-9 w-full"
                                    src={fileHref(row, audio.assetId)}
                                    aria-label={`${t("audio")} ${item.hanzi}`}
                                  />
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </Section>
                    )}
                    {row.grammar.length > 0 && (
                      <Section title={t("grammar")}>
                        <ul className="grid gap-3">
                          {row.grammar.map((item) => (
                            <li
                              key={item.key}
                              className="border-l-2 border-primary pl-3"
                            >
                              <p className="font-medium">{item.title}</p>
                              {item.structure ? (
                                <p className="font-mono text-sm">
                                  {item.structure}
                                </p>
                              ) : null}
                              {item.explanation ? (
                                <p className="text-sm text-muted-foreground">
                                  {item.explanation}
                                </p>
                              ) : null}
                              {item.examples.length > 0 && (
                                <ul className="mt-1 grid gap-0.5 text-sm">
                                  {item.examples.map((example, index) => (
                                    <li key={index}>
                                      {example.text}
                                      {example.meaning ? (
                                        <span className="text-muted-foreground">
                                          {" "}
                                          — {example.meaning}
                                        </span>
                                      ) : null}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </li>
                          ))}
                        </ul>
                      </Section>
                    )}
                    {(documents.length > 0 || lessonItems.length > 0) && (
                      <Section title={t("attachments")}>
                        <ul className="grid gap-1.5">
                          {lessonItems.map((item) => (
                            <li
                              key={item.shareId}
                              className="flex min-w-0 items-center gap-2 rounded-lg border py-1.5 pr-1.5 pl-3 text-sm"
                            >
                              <Paperclip
                                aria-hidden
                                className="size-4 shrink-0 text-muted-foreground"
                              />
                              <span className="min-w-0 flex-1 truncate">
                                {item.title}
                              </span>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="min-h-11 shrink-0 sm:min-h-8"
                                onClick={() => setDocumentPreview(item)}
                              >
                                <Eye aria-hidden />
                                <span className="sr-only sm:not-sr-only">
                                  {t("preview")}
                                </span>
                              </Button>
                              {item.allowDownload && item.kind === "FILE" && (
                                <a
                                  aria-label={t("download")}
                                  title={t("download")}
                                  className={cn(
                                    buttonVariants({
                                      variant: "ghost",
                                      size: "icon-sm",
                                    }),
                                    "size-11 shrink-0 sm:size-8",
                                  )}
                                  href={shareHref(item, true)}
                                >
                                  <Download aria-hidden />
                                </a>
                              )}
                            </li>
                          ))}
                          {documents.map((item) => (
                            <li
                              key={item.id}
                              className="flex min-w-0 items-center gap-2 rounded-lg border py-1.5 pr-1.5 pl-3 text-sm"
                            >
                              <Paperclip
                                aria-hidden
                                className="size-4 shrink-0 text-muted-foreground"
                              />
                              <span className="min-w-0 flex-1 truncate">
                                {item.title}
                                {item.bytes != null ? (
                                  <span className="text-xs text-muted-foreground">
                                    {" "}
                                    · {formatBytes(item.bytes, locale)}
                                  </span>
                                ) : null}
                              </span>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="min-h-11 shrink-0 sm:min-h-8"
                                onClick={() =>
                                  setPreview({ row, attachment: item })
                                }
                              >
                                <Eye aria-hidden />
                                <span className="hidden sm:inline">
                                  {t("preview")}
                                </span>
                                <span className="sr-only sm:hidden">
                                  {t("preview")}
                                </span>
                              </Button>
                              {item.allowDownload && item.assetId && (
                                <a
                                  aria-label={t("download")}
                                  title={t("download")}
                                  className={cn(
                                    buttonVariants({
                                      variant: "ghost",
                                      size: "icon-sm",
                                    }),
                                    "size-11 shrink-0 sm:size-8",
                                  )}
                                  href={`${fileHref(row, item.assetId)}&download=1`}
                                >
                                  <Download aria-hidden />
                                </a>
                              )}
                            </li>
                          ))}
                        </ul>
                      </Section>
                    )}
                    <div className="flex justify-end print:hidden">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-11 text-muted-foreground sm:min-h-8"
                        onClick={() => window.print()}
                      >
                        <Printer aria-hidden />
                        {t("print")}
                      </Button>
                    </div>
                  </article>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <FilePreview
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
        name={preview?.attachment.title ?? ""}
        group={preview?.attachment.formatGroup ?? null}
        src={
          preview?.attachment.assetId
            ? fileHref(preview.row, preview.attachment.assetId)
            : null
        }
        downloadHref={
          preview?.attachment.assetId && preview.attachment.allowDownload
            ? `${fileHref(preview.row, preview.attachment.assetId)}&download=1`
            : null
        }
      />
      <FilePreview
        open={Boolean(documentPreview)}
        onOpenChange={(open) => {
          if (!open) setDocumentPreview(null);
        }}
        name={documentPreview?.title ?? ""}
        group={
          documentPreview?.group === "LINK"
            ? null
            : (documentPreview?.group ?? null)
        }
        src={
          documentPreview?.kind === "FILE" ? shareHref(documentPreview) : null
        }
        downloadHref={
          documentPreview?.kind === "LINK"
            ? documentPreview.externalUrl
            : documentPreview?.allowDownload
              ? shareHref(documentPreview, true)
              : null
        }
      />
    </DataPanel>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-2">
      <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}

/** Nội dung Tiptap có chữ hoặc ảnh thật (bỏ đoạn trống). */
function hasContent(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const value = node as { type?: string; text?: string; content?: unknown[] };
  if (value.type === "text") return Boolean(value.text?.trim());
  if (value.type === "image") return true;
  return (value.content ?? []).some(hasContent);
}
