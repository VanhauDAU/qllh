"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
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
  const rows = (query.data ?? []).filter((row) =>
    row.searchText.includes(term),
  );
  return (
    <DataPanel title={t("title")}>
      <div className="border-b p-3">
        <label>
          <span className="sr-only">{t("search")}</span>
          <Input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={t("search")}
            className="min-h-11"
          />
        </label>
      </div>
      {!rows.length ? (
        <EmptyState
          title={q ? t("noResults") : t("studentEmpty")}
          mascot="empty"
        />
      ) : (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.journalId} className="p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <BookOpen className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{row.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {row.lessonCode} ·{" "}
                    {date(row.lessonStartsAt, false, row.lessonTimezone)}
                  </p>
                  {row.summary && <p className="mt-1 text-sm">{row.summary}</p>}
                </div>
                <Button
                  variant="outline"
                  className="min-h-11"
                  aria-expanded={opened === row.journalId}
                  onClick={() =>
                    setOpened(opened === row.journalId ? null : row.journalId)
                  }
                >
                  {t("showMore")}
                </Button>
              </div>
              {opened === row.journalId && (
                <article
                  data-journal-print
                  className="mt-4 space-y-5 rounded-xl border bg-muted/20 p-4 print:border-0 print:p-0"
                >
                  {row.objectives && (
                    <section>
                      <h4 className="font-semibold">{t("objectives")}</h4>
                      <p className="whitespace-pre-wrap text-sm">
                        {row.objectives}
                      </p>
                    </section>
                  )}
                  <section>
                    <h4 className="mb-2 font-semibold">{t("content")}</h4>
                    <RichTextView
                      content={row.body}
                      resolveImageSrc={(imageId) => fileHref(row, imageId)}
                    />
                  </section>
                  {row.vocabulary.length > 0 && (
                    <section>
                      <h4 className="font-semibold">{t("vocabulary")}</h4>
                      <ul className="mt-2 divide-y rounded-lg border bg-card">
                        {row.vocabulary.map((item) => (
                          <li
                            key={item.key}
                            className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-2 text-sm"
                          >
                            <strong className="text-base">{item.hanzi}</strong>
                            <span>{item.pinyin}</span>
                            <span className="text-muted-foreground">
                              {item.meaning}
                            </span>
                            {(() => {
                              const audio = row.attachments.find(
                                (attachment) =>
                                  attachment.kind === "VOCAB_AUDIO" &&
                                  attachment.vocabKey === item.key,
                              );
                              return audio?.assetId ? (
                                <audio
                                  controls
                                  preload="none"
                                  className="h-11 w-full max-w-sm"
                                  src={fileHref(row, audio.assetId)}
                                  aria-label={`${t("audio")} ${item.hanzi}`}
                                />
                              ) : null;
                            })()}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {row.grammar.length > 0 && (
                    <section>
                      <h4 className="font-semibold">{t("grammar")}</h4>
                      <ul className="mt-2 space-y-2">
                        {row.grammar.map((item) => (
                          <li
                            key={item.key}
                            className="rounded-lg border bg-card p-3"
                          >
                            <strong>{item.title}</strong>
                            <p className="text-sm">{item.structure}</p>
                            <p className="text-sm text-muted-foreground">
                              {item.explanation}
                            </p>
                            {item.examples.length > 0 && (
                              <ul className="mt-2 space-y-1 text-sm">
                                {item.examples.map((example, index) => (
                                  <li key={index}>
                                    {example.text}
                                    {example.meaning
                                      ? ` · ${example.meaning}`
                                      : ""}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {row.attachments.some((item) => item.kind === "DOCUMENT") && (
                    <section>
                      <h4 className="font-semibold">{t("attachments")}</h4>
                      <ul>
                        {row.attachments
                          .filter((item) => item.kind === "DOCUMENT")
                          .map((item) => (
                            <li
                              key={item.id}
                              className="flex min-w-0 flex-col gap-2 rounded-lg border p-3 text-sm sm:flex-row sm:items-center"
                            >
                              <span className="min-w-0 flex-1 break-words">
                                {item.title}
                                {item.bytes != null
                                  ? ` · ${formatBytes(item.bytes, locale)}`
                                  : ""}
                              </span>
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  variant="outline"
                                  className="min-h-11"
                                  onClick={() =>
                                    setPreview({ row, attachment: item })
                                  }
                                >
                                  {t("preview")}
                                </Button>
                                {item.allowDownload && item.assetId && (
                                  <a
                                    className="inline-flex min-h-11 items-center rounded-md border px-3"
                                    href={`${fileHref(row, item.assetId)}&download=1`}
                                  >
                                    {t("download")}
                                  </a>
                                )}
                              </div>
                            </li>
                          ))}
                      </ul>
                    </section>
                  )}
                  <Button
                    variant="outline"
                    className="min-h-11 print:hidden"
                    onClick={() => window.print()}
                  >
                    {t("print")}
                  </Button>
                </article>
              )}
            </li>
          ))}
        </ul>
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
