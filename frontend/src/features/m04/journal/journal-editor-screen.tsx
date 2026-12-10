"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BookOpen,
  BookmarkPlus,
  Copy,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  History as HistoryIcon,
  LockKeyhole,
  MoreHorizontal,
  Paperclip,
  Pencil,
  PenLine,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { EMPTY_JOURNAL_DOC, type JournalDoc } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { RichTextView } from "@qllh/ui/components/rich-text/rich-text-view";
import { M04RichTextEditor } from "@/features/m04/shared/rich-text";
import {
  browserTransportDeps,
  precheckFile,
  UploadJob,
} from "@/features/m04/shared/upload-transport";
import { useUploadReason } from "@/features/m04/shared/upload-reason";
import { FilePreview } from "@/features/m04/shared/file-preview";
import { formatBytes } from "@/lib/format";
import { useLocale } from "next-intl";
import type { FormatGroup } from "@qllh/domain";
import {
  DocumentPicker,
  type PickedVersion,
} from "@/features/m04/library/document-picker";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { MascotLoader } from "@/features/mascot";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { SectionTabs } from "@/features/portals/shared/section-tabs";
import { LessonDocumentsSection } from "@/features/m04/library/lesson-documents";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { useJournalDate, useJournalScheduleTime, useJournalText } from "./text";
import "./journal-print.css";

type Word = {
  key: string;
  hanzi: string;
  pinyin: string | null;
  meaning: string | null;
  partOfSpeech: string | null;
  example: string | null;
  exampleMeaning: string | null;
};
type Grammar = {
  key: string;
  title: string;
  structure: string | null;
  explanation: string | null;
  examples: Array<{ text: string; meaning: string | null }>;
};
type Draft = {
  title: string;
  summary: string | null;
  objectives: string | null;
  body: JournalDoc;
  keyPoints: string | null;
  review: string | null;
  vocabulary: Word[];
  grammar: Grammar[];
};
type Attachment = {
  kind: "DOCUMENT" | "VOCAB_AUDIO";
  versionId: string;
  caption: string | null;
  position: number;
  vocabKey: string | null;
  id?: string;
  docVersion?: {
    assetId: string | null;
    bytes: bigint | number | null;
    asset: { status: string; formatGroup: FormatGroup | null } | null;
    document: { name: string };
  };
  share?: { id: string } | null;
  group?: FormatGroup;
  bytes?: number | null;
};
type Revision = Draft & {
  id: string;
  version: number;
  attachments: Attachment[];
};
type PrivateNote = {
  version: number;
  evaluation: string | null;
  uncovered: string | null;
  difficulty: string | null;
  improvement: string | null;
  nextPlan: string | null;
  other: string | null;
  objectiveStatus: "NOT_ASSESSED" | "DONE" | "PARTIAL" | "NOT_DONE";
};
type Journal = {
  id: string;
  code: string;
  status: "DRAFT" | "PUBLISHED" | "UNPUBLISHED";
  version: number;
  scheduledPublishAt: string | null;
  everPublished: boolean;
  lessonId: string;
  lesson: { code: string; startsAt: string; status: string; timezone: string };
  classroom: { name: string; status: string };
  draftRevision: Revision | null;
  publishedRevision: Revision | null;
  privateNote: PrivateNote | null;
  images: Array<{ id: string; assetId: string }>;
  unsharedVersionIds: string[];
};
const EMPTY: Draft = {
  title: "",
  summary: null,
  objectives: null,
  body: EMPTY_JOURNAL_DOC,
  keyPoints: null,
  review: null,
  vocabulary: [],
  grammar: [],
};
const PRIVATE: PrivateNote = {
  version: 0,
  evaluation: null,
  uncovered: null,
  difficulty: null,
  improvement: null,
  nextPlan: null,
  other: null,
  objectiveStatus: "NOT_ASSESSED",
};
const newKey = () => crypto.randomUUID().replaceAll("-", "").slice(0, 24);
const localDateTime = (value: number) => {
  const date = new Date(value - new Date(value).getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 16);
};

/** Q14: mục tùy chọn của "Nội dung lớp", ẩn khi trống. */
type OptionalField = "summary" | "objectives" | "keyPoints" | "review";
const OPTIONAL_FIELDS: OptionalField[] = [
  "summary",
  "objectives",
  "keyPoints",
  "review",
];
const OPTIONAL_FIELD_LABEL = {
  summary: "summary",
  objectives: "objectivesField",
  keyPoints: "keyPoints",
  review: "review",
} as const;

export function JournalEditorScreen({ journalId }: { journalId: string }) {
  const t = useJournalText();
  const uploadReason = useUploadReason();
  const locale = useLocale();
  const date = useJournalDate();
  const scheduleTime = useJournalScheduleTime();
  const errorText = useErrorText();
  const idem = useIdempotencyKey();
  const router = useRouter();
  const tab = useSearchParams().get("tab") ?? "noi-dung";
  const query = useApiQuery<Journal>(
    `/api/m04/journals/${encodeURIComponent(journalId)}`,
  );
  const row = query.data;
  // Q13: tab Tài liệu là Tài liệu buổi; cùng khóa cache với mục trong buổi.
  const lessonDocuments = useApiQuery<{ items: unknown[] }>(
    row
      ? `/api/m04/lessons/${encodeURIComponent(row.lessonId)}/documents`
      : null,
    { keepPrevious: true },
  );
  // Q14: mục tùy chọn giáo viên vừa bấm "+ Thêm mục" (chưa có nội dung).
  const [extraFields, setExtraFields] = useState<Set<OptionalField>>(
    () => new Set(),
  );
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [note, setNote] = useState<PrivateNote>(PRIVATE);
  const [draftVersion, setDraftVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<
    "saved" | "saving" | "error" | "stale"
  >("saved");
  const [staleOpen, setStaleOpen] = useState(false);
  const [staleAt, setStaleAt] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [picker, setPicker] = useState(false);
  const [audioKey, setAudioKey] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [unscheduleOpen, setUnscheduleOpen] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [previewMobile, setPreviewMobile] = useState(false);
  const [newImages, setNewImages] = useState<Record<string, string>>({});
  const [imageProgress, setImageProgress] = useState<number | null>(null);
  const [filePreview, setFilePreview] = useState<Attachment | null>(null);
  const lessonChoices = useApiQuery<
    Array<{
      id: string;
      code: string;
      classroom: { name: string };
      journal: { id: string } | null;
    }>
  >(copyOpen ? "/api/m04/journals" : null);
  const [notify, setNotify] = useState(true);
  const [shareIds, setShareIds] = useState<string[]>([]);
  const [changeNote, setChangeNote] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [newWord, setNewWord] = useState("");
  const [newGrammar, setNewGrammar] = useState("");
  const [newExamples, setNewExamples] = useState<Record<string, string>>({});
  const generation = useRef(0);
  const saving = useRef(false);
  const resolveImageSrc = useCallback(
    (imageId: string) => {
      const assetId =
        newImages[imageId] ??
        row?.images?.find((item) => item.id === imageId)?.assetId;
      return assetId ? `/api/m04/files/${encodeURIComponent(assetId)}` : null;
    },
    [newImages, row],
  );
  const attachmentName = (item: Attachment) =>
    item.docVersion?.document.name ?? item.caption ?? t("documents");
  const attachmentGroup = (item: Attachment) =>
    item.docVersion?.asset?.formatGroup ?? item.group ?? null;
  const attachmentBytes = (item: Attachment) =>
    item.docVersion?.bytes ?? item.bytes ?? null;
  const attachmentSrc = (item: Attachment) =>
    item.docVersion?.assetId
      ? `/api/m04/files/${encodeURIComponent(item.docVersion.assetId)}`
      : `/api/m04/versions/${encodeURIComponent(item.versionId)}/file`;
  const attachmentStatus = (item: Attachment) => {
    const status = item.docVersion?.asset?.status;
    if (status === "FAILED" || status === "REJECTED") return "fileError";
    if (status && status !== "READY") return "processing";
    return item.share ||
      (item.docVersion &&
        row &&
        !row.unsharedVersionIds.includes(item.versionId))
      ? "shared"
      : "pendingShare";
  };
  const onImageUpload = useCallback(
    async (file: File) => {
      const checked = precheckFile(file, "JOURNAL_IMAGE");
      if (!checked.ok) {
        toast.error(uploadReason(checked.code, checked.details));
        return null;
      }
      const job = new UploadJob(
        file,
        { purpose: "JOURNAL_IMAGE", context: { journalId } },
        browserTransportDeps(),
        (snapshot) => {
          setImageProgress(
            snapshot.phase === "uploading"
              ? Math.round(
                  (snapshot.loaded / Math.max(snapshot.total, 1)) * 100,
                )
              : snapshot.phase === "processing"
                ? 100
                : null,
          );
        },
      );
      const snapshot = await job.start();
      setImageProgress(null);
      const result = snapshot.result;
      if (snapshot.phase !== "ready" || !result?.imageId) {
        toast.error(
          snapshot.code
            ? uploadReason(snapshot.code, snapshot.details)
            : t("imageUploadFailed"),
        );
        return null;
      }
      setNewImages((current) => ({
        ...current,
        [result.imageId!]: result.uploadId,
      }));
      return { imageId: result.imageId };
    },
    [uploadReason, journalId, t],
  );

  useEffect(() => {
    if (!row) return;
    const revision = row.draftRevision ?? row.publishedRevision;
    if (revision) {
      setDraft({
        title: revision.title,
        summary: revision.summary,
        objectives: revision.objectives,
        body: revision.body,
        keyPoints: revision.keyPoints,
        review: revision.review,
        vocabulary: revision.vocabulary,
        grammar: revision.grammar,
      });
      setAttachments(revision.attachments);
      setDraftVersion(row.draftRevision?.version ?? 0);
    }
    setNote(row.privateNote ?? PRIVATE);
    generation.current = 0;
    setDirty(false);
    setSaveState("saved");
    setStaleAt(null);
  }, [row]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = t("leave");
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, t]);

  const change = useCallback((patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    generation.current++;
    setDirty(true);
    setSaveState((current) => (current === "stale" ? "stale" : "saving"));
  }, []);

  function addWord() {
    if (!newWord.trim()) return;
    change({
      vocabulary: [
        ...draft.vocabulary,
        {
          key: newKey(),
          hanzi: newWord.trim(),
          pinyin: null,
          meaning: null,
          partOfSpeech: null,
          example: null,
          exampleMeaning: null,
        },
      ],
    });
    setNewWord("");
  }
  function addGrammar() {
    if (!newGrammar.trim()) return;
    change({
      grammar: [
        ...draft.grammar,
        {
          key: newKey(),
          title: newGrammar.trim(),
          structure: null,
          explanation: null,
          examples: [],
        },
      ],
    });
    setNewGrammar("");
  }
  function addExample(grammarKey: string) {
    const value = newExamples[grammarKey]?.trim();
    if (!value) return;
    change({
      grammar: draft.grammar.map((item) =>
        item.key === grammarKey
          ? {
              ...item,
              examples: [...item.examples, { text: value, meaning: null }],
            }
          : item,
      ),
    });
    setNewExamples((current) => ({ ...current, [grammarKey]: "" }));
  }
  function removeAttachment(match: (item: Attachment) => boolean) {
    setAttachments((current) => current.filter((item) => !match(item)));
    generation.current++;
    setDirty(true);
  }

  const save = useCallback(async () => {
    if (!row?.draftRevision || saving.current) return false;
    saving.current = true;
    const before = generation.current;
    setSaveState("saving");
    const result = await apiRequest<{ version: number }>(
      `/api/m04/journals/${journalId}/draft`,
      {
        method: "PUT",
        body: {
          expectedVersion: draftVersion,
          draft,
          attachments,
          ...(row.classroom.status === "COMPLETED" ? { correctionReason } : {}),
        },
      },
    );
    saving.current = false;
    if (!result.ok) {
      setSaveState(result.code === "JOURNAL_DRAFT_STALE" ? "stale" : "error");
      if (result.code === "JOURNAL_DRAFT_STALE")
        setStaleAt(String(result.details?.updatedAt ?? ""));
      if (result.code !== "JOURNAL_DRAFT_STALE")
        toast.error(errorText(result.code));
      return false;
    }
    setDraftVersion(result.data.version);
    if (generation.current === before) {
      setDirty(false);
      setSaveState("saved");
    }
    return true;
  }, [
    row,
    journalId,
    draftVersion,
    draft,
    attachments,
    correctionReason,
    errorText,
  ]);

  useEffect(() => {
    if (!dirty || !row?.draftRevision || staleAt !== null) return;
    const timer = window.setTimeout(() => void save(), 3000);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, attachments, row, staleAt, save]);

  async function publish() {
    if (!row) return { ok: false as const, code: "JOURNAL_NOT_FOUND" };
    if (dirty && !(await save()))
      return { ok: false as const, code: "JOURNAL_DRAFT_STALE" };
    const body = {
      expectedVersion: row.version,
      confirmShareVersionIds: shareIds,
      notify,
      changeNote,
      ...(row.classroom.status === "COMPLETED" ? { correctionReason } : {}),
    };
    const result = await apiRequest<{ id: string }>(
      `/api/m04/journals/${journalId}/publish`,
      {
        method: "POST",
        body,
        idempotencyKey: idem.keyFor({ journalId, body }),
      },
    );
    if (!result.ok) {
      if (result.code === "SHARES_CONFIRMATION_REQUIRED") {
        setShareIds((result.details?.versionIds as string[]) ?? []);
      }
      return result;
    }
    setPublishOpen(false);
    setShareIds([]);
    await query.refetch();
    return result;
  }

  function openSchedule() {
    if (!row) return;
    setScheduleAt(
      localDateTime(
        Math.max(Date.now() + 120_000, new Date(row.lesson.startsAt).getTime()),
      ),
    );
    setShareIds(row.unsharedVersionIds);
    setScheduleOpen(true);
  }

  async function schedule() {
    if (!row) return { ok: false as const, code: "JOURNAL_NOT_FOUND" };
    if (dirty && !(await save()))
      return { ok: false as const, code: "JOURNAL_DRAFT_STALE" };
    const at = new Date(scheduleAt);
    if (!Number.isFinite(at.getTime()))
      return { ok: false as const, code: "JOURNAL_TOO_EARLY" };
    const latest = await apiRequest<Journal>(`/api/m04/journals/${journalId}`);
    if (!latest.ok) return latest;
    if (latest.data.version !== row.version)
      return { ok: false as const, code: "STALE_VERSION" };
    setShareIds(latest.data.unsharedVersionIds);
    const result = await apiRequest<{ scheduledPublishAt: string }>(
      `/api/m04/journals/${journalId}/schedule`,
      {
        method: "POST",
        body: {
          expectedVersion: row.version,
          scheduledPublishAt: at.toISOString(),
          confirmShareVersionIds: latest.data.unsharedVersionIds,
          notify,
        },
      },
    );
    if (!result.ok) {
      if (result.code === "SHARES_CONFIRMATION_REQUIRED")
        setShareIds((result.details?.versionIds as string[]) ?? []);
      return result;
    }
    setScheduleOpen(false);
    setShareIds([]);
    await query.refetch();
    return result;
  }

  async function unschedule() {
    if (!row) return { ok: false as const, code: "JOURNAL_NOT_FOUND" };
    const result = await apiRequest(
      `/api/m04/journals/${journalId}/unschedule`,
      {
        method: "POST",
        body: { expectedVersion: row.version },
      },
    );
    if (result.ok) await query.refetch();
    return result;
  }

  async function startEdit() {
    if (!row) return;
    const result = await apiRequest(`/api/m04/journals/${journalId}/edit`, {
      method: "POST",
      body: { expectedVersion: row.version },
    });
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    await query.refetch();
  }

  async function saveNote() {
    const result = await apiRequest(
      `/api/m04/journals/${journalId}/private-note`,
      { method: "PUT", body: { ...note, expectedVersion: note.version } },
    );
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("saved"));
    await query.refetch();
  }

  if (query.isPending) return <MascotLoader active />;
  if (query.isError || !row)
    return (
      <EmptyState
        title={t("error")}
        description={
          <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
        }
      />
    );
  const isEditable = Boolean(row.draftRevision);
  const showField = (field: OptionalField) =>
    Boolean(draft[field]?.trim()) || extraFields.has(field);
  const hiddenFields = OPTIONAL_FIELDS.filter((field) => !showField(field));
  // Q14: tab có nội dung hiện số mục để biết đã điền tới đâu.
  const countBadge = (count: number) => (count ? String(count) : undefined);
  const legacyDocuments = attachments.filter(
    (item) => item.kind === "DOCUMENT",
  );
  const sections = [
    { id: "noi-dung", label: t("content"), icon: BookOpen },
    {
      id: "tu-vung",
      label: t("vocabulary"),
      icon: GraduationCap,
      badge: countBadge(draft.vocabulary.length),
    },
    {
      id: "ngu-phap",
      label: t("grammar"),
      icon: PenLine,
      badge: countBadge(draft.grammar.length),
    },
    {
      id: "tai-lieu",
      label: t("documents"),
      icon: Paperclip,
      badge: countBadge(
        (lessonDocuments.data?.items.length ?? 0) + legacyDocuments.length,
      ),
    },
    {
      id: "bai-tap",
      label: t("assignments"),
      icon: FileText,
      badge: t("coming"),
    },
    { id: "ghi-chu", label: t("privateNote"), icon: LockKeyhole },
  ];
  const statusLabel = row.scheduledPublishAt
    ? t("scheduledAt").replace(
        "{time}",
        scheduleTime(row.scheduledPublishAt, row.lesson.timezone),
      )
    : row.status === "PUBLISHED"
      ? t("published")
      : row.status === "UNPUBLISHED"
        ? t("unpublished")
        : t("draft");
  const needsSchedule =
    isEditable &&
    !row.scheduledPublishAt &&
    row.classroom.status === "ACTIVE" &&
    new Date(row.lesson.startsAt).getTime() > Date.now();
  const mainActionLabel = row.scheduledPublishAt
    ? t("unschedule")
    : needsSchedule
      ? t("schedule")
      : t("publish");
  const mainAction = () =>
    row.scheduledPublishAt
      ? setUnscheduleOpen(true)
      : needsSchedule
        ? openSchedule()
        : setPublishOpen(true);
  return (
    <div className="min-w-0 pb-36 sm:pb-0">
      <div className="sticky top-0 z-20 -mx-4 mb-5 border-b bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <p className="text-xs text-muted-foreground">
              {row.classroom.name} · {row.lesson.code} ·{" "}
              {date(row.lesson.startsAt, true, row.lesson.timezone)}
            </p>
            <div className="flex items-center gap-2">
              <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">
                {draft.title || row.code}
              </h1>
              <StatusBadge
                status={row.scheduledPublishAt ? "SCHEDULED" : row.status}
                label={statusLabel}
              />
            </div>
          </div>
          <span aria-live="polite" className="text-xs text-muted-foreground">
            {saveState === "saving"
              ? t("saving")
              : saveState === "saved"
                ? t("saved")
                : saveState === "stale"
                  ? t("stale")
                  : t("saveFailed")}
          </span>
          {saveState === "stale" ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void query.refetch()}>
                {t("reload")}
              </Button>
              <Button variant="outline" onClick={() => setStaleOpen(true)}>
                {t("saveMine")}
              </Button>
            </div>
          ) : saveState === "error" ? (
            <Button variant="outline" onClick={() => void save()}>
              {t("retry")}
            </Button>
          ) : null}
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setPreview(!preview)}
          >
            {preview ? t("closePreview") : t("preview")}
          </Button>
          {isEditable && (
            <Button
              className="hidden min-h-11 sm:inline-flex"
              onClick={mainAction}
            >
              {mainActionLabel}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" className="min-h-11" />}
            >
              <MoreHorizontal aria-hidden />
              {t("more")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {!isEditable && (
                <DropdownMenuItem onClick={() => void startEdit()}>
                  <Pencil aria-hidden />
                  {t("edit")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setHistoryOpen(true)}>
                <HistoryIcon aria-hidden />
                {t("history")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setTemplateOpen(true)}>
                <BookmarkPlus aria-hidden />
                {t("saveTemplate")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setCopyOpen(true)}>
                <Copy aria-hidden />
                {t("copyTo")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => window.print()}>
                <Printer aria-hidden />
                {t("print")}
              </DropdownMenuItem>
              {!row.everPublished || row.status === "PUBLISHED" ? (
                <DropdownMenuSeparator />
              ) : null}
              {!row.everPublished && (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 aria-hidden />
                  {t("delete")}
                </DropdownMenuItem>
              )}
              {row.status === "PUBLISHED" && (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setUnpublishOpen(true)}
                >
                  <EyeOff aria-hidden />
                  {t("unpublish")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {preview ? (
        <DataPanel
          title={t("studentPreview")}
          className={`mx-auto ${previewMobile ? "max-w-[390px]" : "max-w-3xl"}`}
        >
          <div className="space-y-5 p-5">
            <Button
              variant="outline"
              className="print:hidden"
              onClick={() => setPreviewMobile(!previewMobile)}
            >
              {previewMobile ? t("desktop") : t("mobile")}
            </Button>
            <h2 className="text-2xl font-semibold">{draft.title}</h2>
            {draft.summary && <p>{draft.summary}</p>}
            {draft.objectives && (
              <p className="whitespace-pre-wrap">{draft.objectives}</p>
            )}
            <RichTextView
              content={draft.body}
              resolveImageSrc={resolveImageSrc}
            />
            {draft.vocabulary.length > 0 && (
              <section>
                <h3 className="font-semibold">{t("vocabulary")}</h3>
                <ul>
                  {draft.vocabulary.map((item) => (
                    <li key={item.key} className="py-2">
                      {item.hanzi} · {item.pinyin} · {item.meaning}
                      {(() => {
                        const audio = attachments.find(
                          (entry) =>
                            entry.kind === "VOCAB_AUDIO" &&
                            entry.vocabKey === item.key,
                        );
                        return (
                          audio && (
                            <audio
                              controls
                              preload="none"
                              className="mt-1 h-11 w-full max-w-sm"
                              src={attachmentSrc(audio)}
                              aria-label={`${t("audio")} ${item.hanzi}`}
                            />
                          )
                        );
                      })()}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {draft.grammar.length > 0 && (
              <section>
                <h3 className="font-semibold">{t("grammar")}</h3>
                <ul>
                  {draft.grammar.map((item) => (
                    <li key={item.key}>
                      {item.title}
                      {item.examples.length > 0 && (
                        <ul>
                          {item.examples.map((example, index) => (
                            <li key={index}>
                              {example.text}
                              {example.meaning ? ` · ${example.meaning}` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {attachments.some((item) => item.kind === "DOCUMENT") && (
              <section className="space-y-2">
                <h3 className="font-semibold">{t("attachments")}</h3>
                {attachments
                  .filter((item) => item.kind === "DOCUMENT")
                  .map((item) => (
                    <div
                      key={item.versionId}
                      className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border p-3"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {attachmentName(item)}
                      </span>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={() => setFilePreview(item)}
                      >
                        {t("preview")}
                      </Button>
                    </div>
                  ))}
              </section>
            )}
          </div>
        </DataPanel>
      ) : (
        <>
          <SectionTabs
            tabs={sections}
            active={sections.some((item) => item.id === tab) ? tab : "noi-dung"}
            label={t("title")}
            variant="pills"
            shallow
          />
          <DataPanel
            title={
              sections.find((item) => item.id === tab)?.label ?? t("content")
            }
          >
            <div className="grid gap-5 p-4 sm:p-6">
              {tab === "noi-dung" && (
                <>
                  <Field
                    label={t("titleField")}
                    value={draft.title}
                    onChange={(v) => change({ title: v })}
                    disabled={!isEditable}
                  />
                  {showField("summary") && (
                    <Area
                      label={t("summary")}
                      value={draft.summary}
                      onChange={(v) => change({ summary: v })}
                      disabled={!isEditable}
                    />
                  )}
                  {showField("objectives") && (
                    <Area
                      label={t("objectivesField")}
                      value={draft.objectives}
                      onChange={(v) => change({ objectives: v })}
                      disabled={!isEditable}
                    />
                  )}
                  <div className="relative space-y-2">
                    <h3 className="text-sm font-medium">{t("body")}</h3>
                    {imageProgress !== null && (
                      <div
                        className="absolute inset-x-2 top-12 z-10 flex h-28 items-center justify-center rounded-xl border bg-muted/80 text-sm font-medium backdrop-blur-sm"
                        role="status"
                        aria-live="polite"
                      >
                        {t("uploadingImage").replace(
                          "{percent}",
                          String(imageProgress),
                        )}
                      </div>
                    )}
                    {isEditable ? (
                      <M04RichTextEditor
                        value={draft.body}
                        onChange={(body) => change({ body })}
                        resolveImageSrc={resolveImageSrc}
                        onImageUpload={onImageUpload}
                        onPasteExternalImage={() =>
                          toast.info(t("externalImage"))
                        }
                      />
                    ) : (
                      <RichTextView
                        content={draft.body}
                        resolveImageSrc={resolveImageSrc}
                      />
                    )}
                  </div>
                  {showField("keyPoints") && (
                    <Area
                      label={t("keyPoints")}
                      value={draft.keyPoints}
                      onChange={(v) => change({ keyPoints: v })}
                      disabled={!isEditable}
                    />
                  )}
                  {showField("review") && (
                    <Area
                      label={t("review")}
                      value={draft.review}
                      onChange={(v) => change({ review: v })}
                      disabled={!isEditable}
                    />
                  )}
                  {isEditable && hiddenFields.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                      <span className="text-sm text-muted-foreground">
                        {t("addSection")}
                      </span>
                      {hiddenFields.map((field) => (
                        <Button
                          key={field}
                          variant="outline"
                          size="sm"
                          className="min-h-9"
                          onClick={() =>
                            setExtraFields((prev) => new Set(prev).add(field))
                          }
                        >
                          <Plus aria-hidden />
                          {t(OPTIONAL_FIELD_LABEL[field])}
                        </Button>
                      ))}
                    </div>
                  )}
                </>
              )}
              {tab === "tu-vung" && (
                <>
                  <div className="grid gap-3">
                    {draft.vocabulary.map((word, index) => (
                      <div
                        key={word.key}
                        className="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-3"
                      >
                        <Field
                          label={t("hanzi")}
                          value={word.hanzi}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              vocabulary: draft.vocabulary.map((item, i) =>
                                i === index ? { ...item, hanzi: v } : item,
                              ),
                            })
                          }
                        />
                        <Field
                          label={t("pinyin")}
                          value={word.pinyin ?? ""}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              vocabulary: draft.vocabulary.map((item, i) =>
                                i === index ? { ...item, pinyin: v } : item,
                              ),
                            })
                          }
                        />
                        <Field
                          label={t("meaning")}
                          value={word.meaning ?? ""}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              vocabulary: draft.vocabulary.map((item, i) =>
                                i === index ? { ...item, meaning: v } : item,
                              ),
                            })
                          }
                        />
                        <Field
                          label={t("partOfSpeech")}
                          value={word.partOfSpeech ?? ""}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              vocabulary: draft.vocabulary.map((item, i) =>
                                i === index
                                  ? { ...item, partOfSpeech: v }
                                  : item,
                              ),
                            })
                          }
                        />
                        <Field
                          label={t("example")}
                          value={word.example ?? ""}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              vocabulary: draft.vocabulary.map((item, i) =>
                                i === index ? { ...item, example: v } : item,
                              ),
                            })
                          }
                        />
                        <Field
                          label={t("exampleMeaning")}
                          value={word.exampleMeaning ?? ""}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              vocabulary: draft.vocabulary.map((item, i) =>
                                i === index
                                  ? { ...item, exampleMeaning: v }
                                  : item,
                              ),
                            })
                          }
                        />
                        <div className="sm:col-span-3 flex flex-wrap items-center gap-2 text-sm">
                          {(() => {
                            const audio = attachments.find(
                              (item) =>
                                item.kind === "VOCAB_AUDIO" &&
                                item.vocabKey === word.key,
                            );
                            const src = audio && attachmentSrc(audio);
                            return audio ? (
                              <div className="min-w-0 flex-1">
                                <span>{attachmentName(audio)}</span>
                                {src && (
                                  <audio
                                    controls
                                    preload="none"
                                    className="mt-1 h-11 w-full max-w-sm"
                                    src={src}
                                    aria-label={`${t("audio")} ${word.hanzi}`}
                                  />
                                )}
                              </div>
                            ) : (
                              <span>{t("audio")}: —</span>
                            );
                          })()}
                          {isEditable &&
                            row.classroom.status !== "COMPLETED" && (
                              <Button
                                variant="outline"
                                className="min-h-11"
                                onClick={() => {
                                  setAudioKey(word.key);
                                  setPicker(true);
                                }}
                              >
                                {t("audio")}
                              </Button>
                            )}
                        </div>
                        {isEditable && (
                          <Button
                            variant="ghost"
                            className="justify-self-start"
                            onClick={() => {
                              change({
                                vocabulary: draft.vocabulary.filter(
                                  (item) => item.key !== word.key,
                                ),
                              });
                              removeAttachment(
                                (item) =>
                                  item.kind === "VOCAB_AUDIO" &&
                                  item.vocabKey === word.key,
                              );
                            }}
                          >
                            {t("removeRow")}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                  {isEditable && (
                    <div className="flex flex-wrap gap-2">
                      <label className="min-w-0 flex-1">
                        <span className="sr-only">{t("hanzi")}</span>
                        <Input
                          value={newWord}
                          onChange={(e) => setNewWord(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addWord();
                            }
                          }}
                          placeholder={t("hanzi")}
                          className="min-h-11"
                        />
                      </label>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={addWord}
                      >
                        {t("addWord")}
                      </Button>
                    </div>
                  )}
                </>
              )}
              {tab === "ngu-phap" && (
                <>
                  <div className="grid gap-3">
                    {draft.grammar.map((grammar, index) => (
                      <div
                        key={grammar.key}
                        className="grid gap-2 rounded-xl border p-3"
                      >
                        <Field
                          label={t("grammarTitle")}
                          value={grammar.title}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              grammar: draft.grammar.map((item, i) =>
                                i === index ? { ...item, title: v } : item,
                              ),
                            })
                          }
                        />
                        <Field
                          label={t("structure")}
                          value={grammar.structure ?? ""}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              grammar: draft.grammar.map((item, i) =>
                                i === index ? { ...item, structure: v } : item,
                              ),
                            })
                          }
                        />
                        <Area
                          label={t("explanation")}
                          value={grammar.explanation}
                          disabled={!isEditable}
                          onChange={(v) =>
                            change({
                              grammar: draft.grammar.map((item, i) =>
                                i === index
                                  ? { ...item, explanation: v }
                                  : item,
                              ),
                            })
                          }
                        />
                        <div className="grid gap-2">
                          <p className="text-sm font-medium">{t("example")}</p>
                          {grammar.examples.map((example, exampleIndex) => (
                            <div
                              key={exampleIndex}
                              className="grid gap-2 rounded-lg bg-muted/30 p-2 sm:grid-cols-2"
                            >
                              <Field
                                label={t("example")}
                                value={example.text}
                                disabled={!isEditable}
                                onChange={(v) =>
                                  change({
                                    grammar: draft.grammar.map((item, i) =>
                                      i === index
                                        ? {
                                            ...item,
                                            examples: item.examples.map(
                                              (part, n) =>
                                                n === exampleIndex
                                                  ? { ...part, text: v }
                                                  : part,
                                            ),
                                          }
                                        : item,
                                    ),
                                  })
                                }
                              />
                              <Field
                                label={t("exampleMeaning")}
                                value={example.meaning ?? ""}
                                disabled={!isEditable}
                                onChange={(v) =>
                                  change({
                                    grammar: draft.grammar.map((item, i) =>
                                      i === index
                                        ? {
                                            ...item,
                                            examples: item.examples.map(
                                              (part, n) =>
                                                n === exampleIndex
                                                  ? { ...part, meaning: v }
                                                  : part,
                                            ),
                                          }
                                        : item,
                                    ),
                                  })
                                }
                              />
                              {isEditable && (
                                <Button
                                  variant="ghost"
                                  className="justify-self-start"
                                  onClick={() =>
                                    change({
                                      grammar: draft.grammar.map((item, i) =>
                                        i === index
                                          ? {
                                              ...item,
                                              examples: item.examples.filter(
                                                (_, n) => n !== exampleIndex,
                                              ),
                                            }
                                          : item,
                                      ),
                                    })
                                  }
                                >
                                  {t("removeRow")}
                                </Button>
                              )}
                            </div>
                          ))}
                          {isEditable && grammar.examples.length < 5 && (
                            <div className="flex flex-wrap gap-2">
                              <label className="min-w-0 flex-1">
                                <span className="sr-only">{t("example")}</span>
                                <Input
                                  value={newExamples[grammar.key] ?? ""}
                                  onChange={(e) =>
                                    setNewExamples((current) => ({
                                      ...current,
                                      [grammar.key]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      addExample(grammar.key);
                                    }
                                  }}
                                  placeholder={t("example")}
                                  className="min-h-11"
                                />
                              </label>
                              <Button
                                variant="outline"
                                className="min-h-11"
                                onClick={() => addExample(grammar.key)}
                              >
                                {t("addExample")}
                              </Button>
                            </div>
                          )}
                        </div>
                        {isEditable && (
                          <Button
                            variant="ghost"
                            className="justify-self-start"
                            onClick={() =>
                              change({
                                grammar: draft.grammar.filter(
                                  (item) => item.key !== grammar.key,
                                ),
                              })
                            }
                          >
                            {t("removeRow")}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                  {isEditable && (
                    <div className="flex flex-wrap gap-2">
                      <label className="min-w-0 flex-1">
                        <span className="sr-only">{t("grammarTitle")}</span>
                        <Input
                          value={newGrammar}
                          onChange={(e) => setNewGrammar(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addGrammar();
                            }
                          }}
                          placeholder={t("grammarTitle")}
                          className="min-h-11"
                        />
                      </label>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        onClick={addGrammar}
                      >
                        {t("addGrammar")}
                      </Button>
                    </div>
                  )}
                </>
              )}
              {tab === "tai-lieu" && (
                <>
                  <p className="text-sm text-muted-foreground">
                    {t("lessonDocumentsHint").replace(
                      "{code}",
                      row.lesson.code,
                    )}
                  </p>
                  <LessonDocumentsSection
                    lessonId={row.lessonId}
                    lessonCode={row.lesson.code}
                    editable={
                      (row.classroom.status === "ACTIVE" ||
                        row.classroom.status === "DRAFT") &&
                      row.lesson.status !== "CANCELLED"
                    }
                  />
                  {legacyDocuments.length > 0 && (
                    <section className="grid gap-2 border-t pt-4">
                      <h3 className="text-sm font-medium">
                        {t("legacyAttachments")}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {t("legacyAttachmentsHint")}
                      </p>
                      {legacyDocuments.map((item) => (
                        <div
                          key={`${item.kind}:${item.versionId}`}
                          className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">
                              {attachmentName(item)}
                            </p>
                            <p className="text-muted-foreground">
                              {attachmentGroup(item) ?? ""}
                              {attachmentBytes(item) != null
                                ? ` · ${formatBytes(Number(attachmentBytes(item)), locale)}`
                                : ""}
                            </p>
                          </div>
                          <StatusBadge
                            status={attachmentStatus(item)}
                            label={t(attachmentStatus(item))}
                          />
                          <Button
                            variant="outline"
                            size="icon"
                            className="size-11"
                            aria-label={t("preview")}
                            onClick={() => setFilePreview(item)}
                          >
                            <Eye aria-hidden />
                          </Button>
                          {isEditable && (
                            <Button
                              variant="outline"
                              size="icon"
                              className="size-11 text-destructive hover:text-destructive"
                              aria-label={t("removeAttachment")}
                              onClick={() =>
                                removeAttachment(
                                  (other) =>
                                    other.versionId === item.versionId &&
                                    other.kind === item.kind,
                                )
                              }
                            >
                              <Trash2 aria-hidden />
                            </Button>
                          )}
                        </div>
                      ))}
                    </section>
                  )}
                </>
              )}
              {tab === "bai-tap" && (
                <EmptyState title={t("coming")} mascot="empty" />
              )}
              {tab === "ghi-chu" && (
                <div className="rounded-xl border bg-muted/40 p-4">
                  <div className="mb-4 flex items-start gap-2">
                    <LockKeyhole className="size-5 text-primary" />
                    <div>
                      <h3 className="font-semibold">{t("privateNote")}</h3>
                      <p className="text-sm text-muted-foreground">
                        {t("privateHint")}
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-4">
                    <label className="grid gap-1 text-sm font-medium">
                      {t("objectives")}
                      <select
                        value={note.objectiveStatus}
                        onChange={(e) =>
                          setNote({
                            ...note,
                            objectiveStatus: e.target
                              .value as PrivateNote["objectiveStatus"],
                          })
                        }
                        className="min-h-11 rounded-md border bg-background px-3"
                      >
                        <option value="NOT_ASSESSED">{t("notAssessed")}</option>
                        <option value="DONE">{t("done")}</option>
                        <option value="PARTIAL">{t("partial")}</option>
                        <option value="NOT_DONE">{t("notDone")}</option>
                      </select>
                    </label>
                    {(
                      [
                        "evaluation",
                        "uncovered",
                        "difficulty",
                        "improvement",
                        "nextPlan",
                        "other",
                      ] as const
                    ).map((key) => (
                      <Area
                        key={key}
                        label={t(key)}
                        value={note[key]}
                        onChange={(v) => setNote({ ...note, [key]: v })}
                      />
                    ))}
                    <Button
                      className="justify-self-start min-h-11"
                      onClick={() => void saveNote()}
                    >
                      {t("savePrivate")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </DataPanel>
        </>
      )}
      {isEditable && (
        <div className="fixed inset-x-0 bottom-20 z-20 border-t bg-background p-3 sm:hidden">
          <Button className="min-h-11 w-full" onClick={mainAction}>
            {mainActionLabel}
          </Button>
        </div>
      )}
      <article data-journal-print className="hidden print:block">
        <p className="text-sm">
          {row.classroom.name} · {row.lesson.code} ·{" "}
          {date(row.lesson.startsAt, true, row.lesson.timezone)}
        </p>
        <h1 className="my-4 text-2xl font-semibold">{draft.title}</h1>
        {draft.summary && <p className="mb-4">{draft.summary}</p>}
        {draft.objectives && (
          <section className="mb-5">
            <h2 className="font-semibold">{t("objectives")}</h2>
            <p className="whitespace-pre-wrap">{draft.objectives}</p>
          </section>
        )}
        <RichTextView content={draft.body} resolveImageSrc={resolveImageSrc} />
        {draft.keyPoints && (
          <section className="mt-5">
            <h2 className="font-semibold">{t("keyPoints")}</h2>
            <p className="whitespace-pre-wrap">{draft.keyPoints}</p>
          </section>
        )}
        {draft.review && (
          <section className="mt-5">
            <h2 className="font-semibold">{t("review")}</h2>
            <p className="whitespace-pre-wrap">{draft.review}</p>
          </section>
        )}
        {draft.vocabulary.length > 0 && (
          <section className="mt-5">
            <h2 className="font-semibold">{t("vocabulary")}</h2>
            <ul>
              {draft.vocabulary.map((item) => (
                <li key={item.key}>
                  {item.hanzi} · {item.pinyin} · {item.meaning}
                </li>
              ))}
            </ul>
          </section>
        )}
        {draft.grammar.length > 0 && (
          <section className="mt-5">
            <h2 className="font-semibold">{t("grammar")}</h2>
            <ul>
              {draft.grammar.map((item) => (
                <li key={item.key}>
                  {item.title} · {item.structure}
                  {item.examples.length > 0 && (
                    <ul>
                      {item.examples.map((example, index) => (
                        <li key={index}>
                          {example.text}
                          {example.meaning ? ` · ${example.meaning}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {attachments.length > 0 && (
          <section className="mt-5">
            <h2 className="font-semibold">{t("attachments")}</h2>
            <ul>
              {attachments.map((item) => (
                <li key={item.versionId}>{item.caption || item.versionId}</li>
              ))}
            </ul>
          </section>
        )}
      </article>
      <DocumentPicker
        open={picker}
        onOpenChange={(open) => {
          setPicker(open);
          if (!open) setAudioKey(null);
        }}
        multiple={!audioKey}
        accept={audioKey ? ["AUDIO"] : undefined}
        onPick={(versions: PickedVersion[]) => {
          // Nhật ký không bật `includeLinks`: bỏ qua phòng hờ nhóm LINK.
          const picked = (audioKey ? versions.slice(0, 1) : versions).flatMap(
            (item) =>
              item.group === "LINK" ? [] : [{ ...item, group: item.group }],
          );
          setAttachments([
            ...attachments.filter(
              (item) => !audioKey || item.vocabKey !== audioKey,
            ),
            ...picked.map((item, index) => ({
              kind: audioKey ? ("VOCAB_AUDIO" as const) : ("DOCUMENT" as const),
              versionId: item.versionId,
              caption: item.name,
              position: attachments.length + index,
              vocabKey: audioKey,
              group: item.group,
              bytes: item.bytes,
            })),
          ]);
          generation.current++;
          setDirty(true);
          setPicker(false);
          setAudioKey(null);
        }}
      />
      <FilePreview
        open={Boolean(filePreview)}
        onOpenChange={(open) => {
          if (!open) setFilePreview(null);
        }}
        name={filePreview ? attachmentName(filePreview) : ""}
        group={filePreview ? attachmentGroup(filePreview) : null}
        src={filePreview ? attachmentSrc(filePreview) : null}
        downloadHref={
          filePreview && attachmentSrc(filePreview)
            ? `${attachmentSrc(filePreview)}?download=1`
            : null
        }
      />
      <ActionDialog
        open={staleOpen}
        onOpenChange={setStaleOpen}
        title={t("saveMine")}
        description={`${t("staleConfirm")}${staleAt ? ` (${date(staleAt, true)})` : ""}`}
        submitLabel={t("saveMine")}
        reason={false}
        onSubmit={async () => {
          const latest = await apiRequest<Journal>(
            `/api/m04/journals/${journalId}`,
          );
          if (!latest.ok) return latest;
          if (!latest.data.draftRevision)
            return { ok: false as const, code: "JOURNAL_ALREADY_PUBLISHED" };
          const result = await apiRequest<{ version: number }>(
            `/api/m04/journals/${journalId}/draft`,
            {
              method: "PUT",
              body: {
                expectedVersion: latest.data.draftRevision.version,
                forkDraft: true,
                draft,
                attachments,
                ...(row.classroom.status === "COMPLETED"
                  ? { correctionReason }
                  : {}),
              },
            },
          );
          if (result.ok) {
            setDraftVersion(result.data.version);
            setDirty(false);
            setSaveState("saved");
            setStaleAt(null);
            await query.refetch();
          }
          return result;
        }}
      />
      <ActionDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title={t("publish")}
        description={t("publishConfirm")}
        submitLabel={t("publish")}
        reason={false}
        onSubmit={publish}
      >
        <ul className="space-y-1 text-sm">
          {attachments.map((item) => (
            <li key={item.versionId}>• {item.caption || item.versionId}</li>
          ))}
        </ul>
        {shareIds.length > 0 && (
          <p className="text-sm text-primary">
            {t("publishConfirm")} ({shareIds.length})
          </p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={notify}
            onChange={(e) => setNotify(e.target.checked)}
          />
          {t("notify")}
        </label>
        {row.everPublished && (
          <Area
            label={t("changeNote")}
            value={changeNote}
            onChange={setChangeNote}
          />
        )}
        {row.classroom.status === "COMPLETED" && (
          <Area
            label={t("correctionReason")}
            value={correctionReason}
            onChange={setCorrectionReason}
          />
        )}
      </ActionDialog>
      <ActionDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        title={t("schedule")}
        description={t("scheduleHint")}
        submitLabel={t("schedule")}
        reason={false}
        onSubmit={schedule}
      >
        <label
          className="grid gap-2 text-sm font-medium"
          htmlFor="journal-schedule-at"
        >
          {t("scheduleAtField")}
          <Input
            id="journal-schedule-at"
            type="datetime-local"
            className="min-h-11"
            min={localDateTime(
              Math.max(Date.now(), new Date(row.lesson.startsAt).getTime()),
            )}
            value={scheduleAt}
            onChange={(event) => setScheduleAt(event.target.value)}
            required
          />
        </label>
        {attachments.length > 0 && (
          <div className="space-y-2 text-sm">
            <p className="font-medium">{t("scheduleShareTitle")}</p>
            <ul className="list-inside list-disc">
              {attachments
                .filter(
                  (item) =>
                    !shareIds.length || shareIds.includes(item.versionId),
                )
                .map((item) => (
                  <li key={item.versionId}>{attachmentName(item)}</li>
                ))}
            </ul>
            <label className="flex items-start gap-2">
              <input type="checkbox" required className="mt-1" />
              {t("scheduleShareConfirm")}
            </label>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={notify}
            onChange={(event) => setNotify(event.target.checked)}
          />
          {t("notify")}
        </label>
      </ActionDialog>
      <ActionDialog
        open={unscheduleOpen}
        onOpenChange={setUnscheduleOpen}
        title={t("unschedule")}
        description={t("unscheduleHint")}
        submitLabel={t("unschedule")}
        reason={false}
        onSubmit={unschedule}
      />
      <ActionDialog
        open={unpublishOpen}
        onOpenChange={setUnpublishOpen}
        title={t("unpublish")}
        description={t("unpublishHint")}
        submitLabel={t("unpublish")}
        destructive
        onSubmit={async (form) => {
          const result = await apiRequest(
            `/api/m04/journals/${journalId}/unpublish`,
            {
              method: "POST",
              body: {
                expectedVersion: row.version,
                reason: form.get("reason"),
              },
            },
          );
          if (result.ok) await query.refetch();
          return result;
        }}
      />
      <ActionDialog
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        title={t("saveTemplate")}
        submitLabel={t("saveTemplate")}
        reason={false}
        onSubmit={(form) =>
          apiRequest("/api/m04/journal-templates", {
            method: "POST",
            body: { name: String(form.get("name")), draft },
          })
        }
      >
        <label className="grid gap-1 text-sm font-medium">
          {t("templateName")}
          <Input
            name="name"
            minLength={1}
            maxLength={100}
            required
            className="min-h-11"
          />
        </label>
      </ActionDialog>
      <ActionDialog
        open={copyOpen}
        onOpenChange={setCopyOpen}
        title={t("copyTo")}
        submitLabel={t("copyTo")}
        reason={false}
        onSubmit={async (form) => {
          const body = { targetLessonId: String(form.get("targetLessonId")) };
          const result = await apiRequest<{ id: string }>(
            `/api/m04/journals/${journalId}/copy`,
            {
              method: "POST",
              body,
              idempotencyKey: idem.keyFor({ journalId, body }),
            },
          );
          if (result.ok) router.push(`/giaovien/nhat-ky/${result.data.id}`);
          return result;
        }}
      >
        <label className="grid gap-1 text-sm font-medium">
          {t("selectTarget")}
          <select
            name="targetLessonId"
            required
            className="min-h-11 rounded-md border bg-background px-3"
          >
            {(lessonChoices.data ?? [])
              .filter((item) => !item.journal)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} · {item.classroom.name}
                </option>
              ))}
          </select>
        </label>
      </ActionDialog>
      <ActionDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("delete")}
        description={t("deleteHint")}
        submitLabel={t("delete")}
        destructive
        reason={false}
        onSubmit={async () => {
          const result = await apiRequest(`/api/m04/journals/${journalId}`, {
            method: "DELETE",
            body: { expectedVersion: row.version },
          });
          if (result.ok) router.push("/giaovien/nhat-ky");
          return result;
        }}
      />
      {historyOpen && (
        <History
          journalId={journalId}
          canRestore={!row.draftRevision}
          onClose={() => setHistoryOpen(false)}
          onRestore={async (revisionId) => {
            const result = await apiRequest(
              `/api/m04/journals/${journalId}/revisions/${revisionId}/restore`,
              { method: "POST", body: { expectedVersion: row.version } },
            );
            if (!result.ok) {
              toast.error(errorText(result.code));
              return;
            }
            setHistoryOpen(false);
            await query.refetch();
          }}
        />
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  disabled?: boolean;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <Input
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11"
      />
    </label>
  );
}
function Area({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string | null;
  onChange(value: string): void;
  disabled?: boolean;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <Textarea
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        rows={3}
      />
    </label>
  );
}
function History({
  journalId,
  canRestore,
  onRestore,
  onClose,
}: {
  journalId: string;
  canRestore: boolean;
  onRestore(revisionId: string): Promise<void>;
  onClose(): void;
}) {
  const t = useJournalText();
  const date = useJournalDate();
  const query = useApiQuery<
    Array<{ id: string; number: number; title: string; publishedAt: string }>
  >(`/api/m04/journals/${journalId}/revisions`);
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("history")}
    >
      <DataPanel title={t("history")} className="w-full max-w-lg bg-background">
        <div className="max-h-[60vh] overflow-y-auto p-4">
          {query.data?.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b py-3 text-sm"
            >
              <p>
                {item.title} · {date(item.publishedAt, true)}
              </p>
              {canRestore && (
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => void onRestore(item.id)}
                >
                  {t("restoreDraft")}
                </Button>
              )}
            </div>
          ))}
          {query.isPending && <MascotLoader active />}
        </div>
        <div className="border-t p-3 text-right">
          <Button onClick={onClose}>{t("cancel")}</Button>
        </div>
      </DataPanel>
    </div>
  );
}
