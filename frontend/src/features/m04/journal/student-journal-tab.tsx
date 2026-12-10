"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  Download,
  Eye,
  FileText,
  Languages,
  Paperclip,
  Printer,
  Search,
  Sparkles,
  Target,
  type LucideIcon,
} from "lucide-react";
import { Input } from "@qllh/ui/components/input";
import { Button } from "@qllh/ui/components/button";
import { RichTextView } from "@qllh/ui/components/rich-text/rich-text-view";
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
  const fileHref = (row: StudentJournal, assetId: string) =>
    `/api/m04/me/journals/${encodeURIComponent(row.journalId)}/files/${encodeURIComponent(assetId)}?membershipId=${encodeURIComponent(membershipId)}`;
  const query = useApiQuery<StudentJournal[]>(
    `/api/m04/me/journals?membershipId=${encodeURIComponent(membershipId)}`,
  );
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
            const chips = [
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
              documents.length
                ? t("attachmentCount").replace(
                    "{count}",
                    String(documents.length),
                  )
                : null,
            ].filter(Boolean);
            return (
              <li
                key={row.journalId}
                className={cn(
                  "overflow-hidden rounded-2xl border bg-card transition-shadow",
                  open ? "shadow-md ring-1 ring-primary/20" : "shadow-xs",
                )}
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpened(open ? "" : row.journalId)}
                  className={cn(
                    "flex w-full items-start gap-3 p-4 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40",
                    open &&
                      "bg-linear-to-br from-primary/10 via-primary/5 to-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "grid w-14 shrink-0 justify-items-center rounded-xl border py-1.5 leading-none whitespace-nowrap",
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
                        month: "short",
                      })}
                    </span>
                    <span className="mt-0.5 text-xl font-semibold tabular-nums">
                      {tile(row.lessonStartsAt, row.lessonTimezone, {
                        day: "numeric",
                      })}
                    </span>
                  </span>
                  <span className="grid min-w-0 flex-1 gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold break-words">
                        {row.title}
                      </span>
                      {row.journalId === latestId ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          <Sparkles aria-hidden className="size-3" />
                          {t("latest")}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-mono">{row.lessonCode}</span> ·{" "}
                      {date(row.lessonStartsAt, false, row.lessonTimezone)}
                    </span>
                    {row.summary ? (
                      <span
                        className={cn(
                          "text-sm text-foreground/90",
                          !open && "line-clamp-2",
                        )}
                      >
                        {row.summary}
                      </span>
                    ) : null}
                    {chips.length ? (
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {chips.map((chip) => (
                          <span
                            key={chip}
                            className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                          >
                            {chip}
                          </span>
                        ))}
                      </span>
                    ) : null}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 self-center text-sm font-medium text-primary">
                    <span className="hidden sm:inline">
                      {open ? t("collapse") : t("viewJournal")}
                    </span>
                    <ChevronDown
                      aria-hidden
                      className={cn(
                        "size-4 transition-transform motion-reduce:transition-none",
                        open && "rotate-180",
                      )}
                    />
                  </span>
                </button>
                {open && (
                  <article
                    data-journal-print
                    className="grid gap-5 border-t p-4 sm:p-5 print:border-0 print:p-0"
                  >
                    {row.objectives && (
                      <Section icon={Target} title={t("objectives")}>
                        <p className="rounded-xl bg-primary/5 px-4 py-3 text-sm whitespace-pre-wrap">
                          {row.objectives}
                        </p>
                      </Section>
                    )}
                    <Section icon={BookOpen} title={t("content")}>
                      <RichTextView
                        content={row.body}
                        resolveImageSrc={(imageId) => fileHref(row, imageId)}
                      />
                    </Section>
                    {row.vocabulary.length > 0 && (
                      <Section icon={Languages} title={t("vocabulary")}>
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
                                className="grid gap-1 rounded-xl border bg-background p-3"
                              >
                                <span className="text-2xl leading-tight font-semibold">
                                  {item.hanzi}
                                </span>
                                {item.pinyin ? (
                                  <span className="text-sm font-medium text-primary">
                                    {item.pinyin}
                                  </span>
                                ) : null}
                                {item.meaning ? (
                                  <span className="text-sm text-muted-foreground">
                                    {item.meaning}
                                  </span>
                                ) : null}
                                {audio?.assetId ? (
                                  <audio
                                    controls
                                    preload="none"
                                    className="mt-1 h-10 w-full"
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
                      <Section icon={FileText} title={t("grammar")}>
                        <ul className="grid gap-2">
                          {row.grammar.map((item) => (
                            <li
                              key={item.key}
                              className="rounded-xl border border-l-4 border-l-primary bg-background p-3"
                            >
                              <p className="font-semibold">{item.title}</p>
                              {item.structure ? (
                                <p className="mt-1 inline-block rounded-md bg-muted px-2 py-0.5 font-mono text-sm">
                                  {item.structure}
                                </p>
                              ) : null}
                              {item.explanation ? (
                                <p className="mt-1 text-sm text-muted-foreground">
                                  {item.explanation}
                                </p>
                              ) : null}
                              {item.examples.length > 0 && (
                                <ul className="mt-2 grid gap-1 border-t pt-2 text-sm">
                                  {item.examples.map((example, index) => (
                                    <li key={index}>
                                      <span className="font-medium">
                                        {example.text}
                                      </span>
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
                    {documents.length > 0 && (
                      <Section icon={Paperclip} title={t("attachments")}>
                        <ul className="grid gap-2">
                          {documents.map((item) => (
                            <li
                              key={item.id}
                              className="flex min-w-0 flex-col gap-2 rounded-xl border bg-background p-3 text-sm sm:flex-row sm:items-center"
                            >
                              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                                  <FileText aria-hidden className="size-4" />
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-medium break-words">
                                    {item.title}
                                  </span>
                                  {item.bytes != null ? (
                                    <span className="text-xs text-muted-foreground">
                                      {formatBytes(item.bytes, locale)}
                                    </span>
                                  ) : null}
                                </span>
                              </span>
                              <span className="flex flex-wrap gap-2">
                                <Button
                                  variant="outline"
                                  className="min-h-11 sm:min-h-9"
                                  onClick={() =>
                                    setPreview({ row, attachment: item })
                                  }
                                >
                                  <Eye aria-hidden />
                                  {t("preview")}
                                </Button>
                                {item.allowDownload && item.assetId && (
                                  <a
                                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 font-medium hover:bg-muted sm:min-h-9"
                                    href={`${fileHref(row, item.assetId)}&download=1`}
                                  >
                                    <Download aria-hidden className="size-4" />
                                    {t("download")}
                                  </a>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </Section>
                    )}
                    <div className="flex justify-end print:hidden">
                      <Button
                        variant="outline"
                        className="min-h-11 sm:min-h-9"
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
    </DataPanel>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-2">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon aria-hidden className="size-4" />
        </span>
        {title}
      </h4>
      {children}
    </section>
  );
}
