"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { parseEmailCsv } from "./csv-email";
import { TeacherRequests } from "./teacher-requests";
import { studentStatusLabel } from "./status-label";

type Student = {
  id: string;
  code: string;
  name: string;
  chineseName: string | null;
  joinedAt: string;
  memberships: { id: string; className: string; status: string }[];
  tags: { label: string }[];
};
type List = { items: Student[]; nextCursor: string | null };
type Stats = {
  students: number;
  membershipTotal: number;
  memberships: Record<string, number>;
};

export function StudentsScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [list, setList] = useState<List | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [labels, setLabels] = useState("");
  const [classId, setClassId] = useState("");
  const [filterClassId, setFilterClassId] = useState("");
  const [tagId, setTagId] = useState("");
  const [allTags, setAllTags] = useState<{ id: string; label: string }[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [csvRows, setCsvRows] = useState<{ email: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function load(cursor?: string) {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (status) p.set("status", status);
    if (filterClassId) p.set("classId", filterClassId);
    if (tagId) p.set("tagId", tagId);
    if (cursor) p.set("cursor", cursor);
    const result = await apiRequest<List>(`/api/m03/students?${p}`);
    if (result.ok)
      setList(
        cursor
          ? {
              items: [...(list?.items ?? []), ...result.data.items],
              nextCursor: result.data.nextCursor,
            }
          : result.data,
      );
    else setMessage(errorText(result.code));
  }
  useEffect(() => {
    void apiRequest<List>("/api/m03/students").then((r) => {
      if (r.ok) setList(r.data);
      else setMessage(t("error"));
    });
    void apiRequest<{ items: { id: string; name: string }[] }>(
      "/api/m02/classes?limit=100",
    ).then((r) => {
      if (r.ok) setClasses(r.data.items);
    });
    void apiRequest<Stats>("/api/m03/students/stats").then((r) => {
      if (r.ok) setStats(r.data);
    });
    void apiRequest<{ id: string; label: string }[]>(
      "/api/m03/students/tags",
    ).then((r) => {
      if (r.ok) setAllTags(r.data);
    });
  }, [t]);
  async function applyTags() {
    setBusy(true);
    const result = await apiRequest("/api/m03/students/bulk", {
      body: {
        action: "TAG",
        studentIds: selected,
        labels: labels
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      },
    });
    setBusy(false);
    setMessage(result.ok ? t("m03StudentsSaved") : errorText(result.code));
    if (result.ok) {
      setSelected([]);
      void load();
    }
  }
  async function exportSelected() {
    const result = await apiRequest<string>("/api/m03/students/bulk", {
      body: { action: "EXPORT", studentIds: selected },
    });
    if (!result.ok) {
      setMessage(errorText(result.code));
      return;
    }
    const url = URL.createObjectURL(
      new Blob([result.data], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "students.csv";
    link.click();
    URL.revokeObjectURL(url);
  }
  async function readFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > 20_000_000) {
      setMessage(t("m03StudentsCsvInvalid"));
      return;
    }
    try {
      setCsvRows(parseEmailCsv(await file.text()));
      setMessage("");
    } catch {
      setMessage(t("m03StudentsCsvInvalid"));
    }
  }
  async function sendCsv() {
    if (!classId || !csvRows.length) return;
    setBusy(true);
    let sent = 0;
    for (let i = 0; i < csvRows.length; i += 20) {
      const result = await apiRequest(
        `/api/m02/classes/${classId}/invitations`,
        { body: { recipients: csvRows.slice(i, i + 20) } },
      );
      if (!result.ok) {
        setMessage(`${sent}/${csvRows.length}: ${errorText(result.code)}`);
        setBusy(false);
        return;
      }
      sent += Math.min(20, csvRows.length - i);
    }
    setBusy(false);
    setMessage(`${t("m03StudentsInvited")}: ${sent}`);
    setCsvRows([]);
  }
  return (
    <div className="space-y-6">
      <PageHeader
        title={t("m03StudentsTitle")}
        description={t("m03StudentsDescription")}
        actions={
          <a className="text-sm underline" href="/api/m03/students/export.csv">
            {t("m03StudentsExport")}
          </a>
        }
      />
      {stats && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4">
            {t("m03StudentsUnique")}: <strong>{stats.students}</strong>
          </div>
          <div className="rounded-xl border bg-card p-4">
            {t("m03StudentsMemberships")}:{" "}
            <strong>{stats.membershipTotal}</strong>
          </div>
          <div className="rounded-xl border bg-card p-4">
            {t("m03StudentsActive")}:{" "}
            <strong>{stats.memberships.ACTIVE ?? 0}</strong>
          </div>
        </div>
      )}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <Input
          aria-label={t("m03StudentsSearch")}
          placeholder={t("m03StudentsSearch")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="max-w-xs"
        />
        <NativeSelect
          aria-label={t("m03StudentsStatus")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <NativeSelectOption value="">
            {t("m03StudentsAll")}
          </NativeSelectOption>
          {["ACTIVE", "PAUSED", "WITHDRAWN", "COMPLETED"].map((s) => (
            <NativeSelectOption key={s} value={s}>
              {studentStatusLabel(t, s)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={t("m03StudentsClasses")}
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
        >
          <NativeSelectOption value="">
            {t("m03StudentsAll")}
          </NativeSelectOption>
          {classes.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={t("m03StudentsTags")}
          value={tagId}
          onChange={(e) => setTagId(e.target.value)}
        >
          <NativeSelectOption value="">
            {t("m03StudentsAll")}
          </NativeSelectOption>
          {allTags.map((tag) => (
            <NativeSelectOption key={tag.id} value={tag.id}>
              {tag.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button type="submit">{t("m03StudentsFilter")}</Button>
      </form>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {selected.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border p-3">
          <span>
            {selected.length} {t("m03StudentsSelected")}
          </span>
          <Input
            aria-label={t("m03StudentsTags")}
            placeholder={t("m03StudentsTags")}
            value={labels}
            onChange={(e) => setLabels(e.target.value)}
            className="max-w-xs"
          />
          <Button disabled={busy} onClick={() => void applyTags()}>
            {t("m03StudentsApplyTags")}
          </Button>
          <Button variant="outline" onClick={() => void exportSelected()}>
            {t("m03StudentsExport")}
          </Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-3">
                <span className="sr-only">{t("m03StudentsSelected")}</span>
              </th>
              <th className="p-3">{t("m03StudentsCode")}</th>
              <th className="p-3">{t("m03StudentsName")}</th>
              <th className="p-3">{t("m03StudentsClasses")}</th>
              <th className="p-3">{t("m03StudentsStatus")}</th>
              <th className="p-3">{t("m03StudentsTags")}</th>
              <th className="p-3">{t("m03StudentsJoined")}</th>
              <th className="p-3">{t("m03StudentsAttendance")}</th>
            </tr>
          </thead>
          <tbody>
            {list?.items.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={selected.includes(s.id)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, s.id]
                          : selected.filter((x) => x !== s.id),
                      )
                    }
                    aria-label={`${t("m03StudentsSelected")} ${s.name}`}
                  />
                </td>
                <td className="p-3">{s.code}</td>
                <td className="p-3">
                  <Link
                    href={`/giaovien/hoc-vien/${s.id}`}
                    className="font-medium underline"
                  >
                    {s.name}
                  </Link>
                  {s.chineseName && (
                    <div className="text-muted-foreground">{s.chineseName}</div>
                  )}
                </td>
                <td className="p-3">
                  {s.memberships
                    .filter((m) => ["ACTIVE", "PAUSED"].includes(m.status))
                    .map((m) => m.className)
                    .join(", ")}
                </td>
                <td className="p-3">
                  {s.memberships
                    .filter((m) => ["ACTIVE", "PAUSED"].includes(m.status))
                    .map((m) => studentStatusLabel(t, m.status))
                    .join(", ")}
                </td>
                <td className="p-3">{s.tags.map((x) => x.label).join(", ")}</td>
                <td className="p-3">{s.joinedAt.slice(0, 10)}</td>
                <td className="p-3">{t("m03StudentsComing")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list?.items.length === 0 && (
          <p className="p-6 text-center text-muted-foreground">
            {t("m03StudentsEmpty")}
          </p>
        )}
      </div>
      {list?.nextCursor && (
        <Button variant="outline" onClick={() => void load(list.nextCursor!)}>
          {t("m03StudentsMore")}
        </Button>
      )}
      <TeacherRequests />
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h2 className="font-semibold">{t("m03StudentsImport")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("m03StudentsImportHelp")}
        </p>
        <Input
          type="file"
          accept=".csv,text/csv"
          aria-label={t("m03StudentsImport")}
          onChange={(e) => void readFile(e.target.files?.[0])}
        />
        <NativeSelect
          aria-label={t("m03StudentsClasses")}
          value={classId}
          onChange={(e) => setClassId(e.target.value)}
        >
          <NativeSelectOption value="">
            {t("m03StudentsClasses")}
          </NativeSelectOption>
          {classes.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {csvRows.length > 0 && (
          <>
            <p>
              {csvRows.length} {t("m03StudentsEmails")}
            </p>
            <div className="max-h-40 overflow-auto text-sm">
              {csvRows.map((r) => (
                <div key={r.email}>
                  {r.email} {r.name}
                </div>
              ))}
            </div>
            <Button disabled={busy || !classId} onClick={() => void sendCsv()}>
              {t("m03StudentsInvite")}
            </Button>
          </>
        )}
      </section>
    </div>
  );
}
