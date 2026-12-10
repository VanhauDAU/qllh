"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  CalendarDays,
  History,
  LayoutGrid,
  Mail,
  MoreHorizontal,
  NotebookPen,
  Pause,
  Play,
  School,
  Undo2,
  UserMinus,
} from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import type { FeeChoice, FeePolicy, FeeUnit } from "@qllh/domain/client";
import { feeChoiceText } from "@/features/m02/tuition/summary";
import {
  AdmissionBadge,
  useFeeText,
} from "@/features/m02/admissions/admission-badge";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { CorrectionDialog } from "./correction-dialog";
import { StudentAttendanceTab } from "../attendance/student-attendance-tab";
import { ClipboardCheck } from "lucide-react";

export type Member = {
  id: string;
  classId: string;
  className: string;
  timezone: string;
  status: string;
  keepSeat: boolean;
  joinedAt: string;
  endedAt: string | null;
  version: number;
  fee: {
    originalFee: string;
    unit: FeeUnit;
    policy: FeePolicy;
    choice: FeeChoice | null;
    currency: string;
  } | null;
  changes: {
    id: string;
    fromStatus: string | null;
    toStatus: string;
    effectiveAt: string;
    reason: string | null;
    voidedAt: string | null;
  }[];
};
type Student = {
  id: string;
  code: string;
  name: string;
  chineseName: string | null;
  email: string | null;
  joinedAt: string;
  memberships: Member[];
  tags: { label: string }[];
  notes: {
    id: string;
    classId: string | null;
    body: string;
    version: number;
  }[];
};
type MemberAction = "pause" | "return" | "withdraw";

const isCurrent = (m: Member) => m.status === "ACTIVE" || m.status === "PAUSED";

/**
 * Trang chi tiết học viên (giáo viên): đầu trang thông tin, 4 tab một mục
 * đích — Tổng quan (lớp đang học + thao tác), Các lớp (cả lớp cũ),
 * Lịch sử (thay đổi trạng thái, sửa sai), Ghi chú riêng.
 */
export function StudentDetailScreen({ studentId }: { studentId: string }) {
  const t = useTranslations();
  const errorText = useErrorText();
  // Tab đọc từ URL phía client: đổi tab tức thì, không gọi lại máy chủ.
  const tab = useSearchParams().get("tab") ?? undefined;
  const studentQuery = useApiQuery<Student>(`/api/m03/students/${studentId}`);
  const student = studentQuery.data ?? null;
  const error = student ? null : (studentQuery.error?.code ?? null);
  const [action, setAction] = useState<{
    member: Member;
    kind: MemberAction;
  } | null>(null);
  const [correction, setCorrection] = useState<{
    member: Member;
    change: Member["changes"][number];
  } | null>(null);

  const load = () => studentQuery.refetch();

  const back = (
    <BackButton
      fallbackHref="/giaovien/hoc-vien"
      fallbackLabel={t("m03StudentsTitle")}
    />
  );
  if (error)
    return (
      <div>
        {back}
        <MascotNotice
          variant="error"
          title={errorText(error)}
          action={<Button onClick={() => void load()}>{t("retry")}</Button>}
        />
      </div>
    );
  if (!student)
    return (
      <div>
        {back}
        <MascotLoader active layout="page" />
      </div>
    );

  const current = student.memberships.filter(isCurrent);
  const changeCount = student.memberships.reduce(
    (n, m) => n + m.changes.length,
    0,
  );
  const tabs = [
    { id: "tong-quan", label: t("m03StudentsOverview"), icon: LayoutGrid },
    {
      id: "lop-hoc",
      label: t("m03StudentsAllClassesTab"),
      icon: School,
      badge: String(student.memberships.length),
    },
    {
      id: "lich-su",
      label: t("m03StudentsChanges"),
      icon: History,
      ...(changeCount ? { badge: String(changeCount) } : {}),
    },
    { id: "diem-danh", label: t("m03AttendanceTitle"), icon: ClipboardCheck },
    { id: "ghi-chu", label: t("m03StudentsNotes"), icon: NotebookPen },
  ];
  const active = pickTab(tabs, tab);
  const openAction = (member: Member, kind: MemberAction) =>
    setAction({ member, kind });

  return (
    <div>
      {back}
      <StudentHero student={student} activeCount={current.length} />
      <SectionTabs
        tabs={tabs}
        active={active}
        label={t("m03StudentsTitle")}
        variant="pills"
        shallow
      />
      {active === "tong-quan" ? (
        current.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {current.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                onAction={(kind) => openAction(member, kind)}
              />
            ))}
          </div>
        ) : (
          <MascotNotice
            variant="empty"
            density="compact"
            title={t("m03StudentsNoCurrentClass")}
            description={t("m03StudentsNoCurrentClassHint")}
          />
        )
      ) : null}
      {active === "lop-hoc" ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[
            ...current,
            ...student.memberships.filter((m) => !isCurrent(m)),
          ].map((member) => (
            <MemberCard
              key={member.id}
              member={member}
              onAction={(kind) => openAction(member, kind)}
            />
          ))}
        </div>
      ) : null}
      {active === "lich-su" ? (
        <ChangesTimeline
          memberships={student.memberships}
          onCorrect={(member, change) => setCorrection({ member, change })}
        />
      ) : null}
      {active === "diem-danh" ? (
        <StudentAttendanceTab studentId={studentId} />
      ) : null}
      {active === "ghi-chu" ? (
        <NotesTab student={student} onSaved={() => void load()} />
      ) : null}

      {action ? (
        <MemberActionDialog
          member={action.member}
          kind={action.kind}
          onClose={() => setAction(null)}
          onDone={() => void load()}
        />
      ) : null}
      {correction ? (
        <CorrectionDialog
          member={correction.member}
          change={correction.change}
          onClose={() => setCorrection(null)}
          onDone={() => void load()}
        />
      ) : null}
    </div>
  );
}

function StudentHero({
  student,
  activeCount,
}: {
  student: Student;
  activeCount: number;
}) {
  const t = useTranslations();
  const format = useFormatter();
  return (
    <section className="mb-6 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs">
      <div className="flex flex-col gap-4 bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-5 sm:flex-row sm:items-center sm:p-6">
        <div
          aria-hidden
          className="grid size-16 shrink-0 place-items-center rounded-full bg-primary text-2xl font-semibold text-primary-foreground"
        >
          {student.name.trim().charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight break-words">
            {student.name}
            {student.chineseName ? (
              <span className="ml-2 text-lg font-normal text-muted-foreground">
                {student.chineseName}
              </span>
            ) : null}
          </h1>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="font-mono">{student.code}</span>
            {student.email ? (
              <span className="inline-flex items-center gap-1.5">
                <Mail aria-hidden className="size-3.5" />
                {student.email}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays aria-hidden className="size-3.5" />
              {t("m03StudentsJoinedOn", {
                date: format.dateTime(new Date(student.joinedAt), {
                  dateStyle: "medium",
                }),
              })}
            </span>
          </p>
          {student.tags.length ? (
            <div className="flex flex-wrap gap-1 pt-1">
              {student.tags.map((tag) => (
                <Badge
                  key={tag.label}
                  variant="outline"
                  className="bg-background font-normal"
                >
                  {tag.label}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>
        <div className="rounded-xl bg-background/80 px-4 py-2 text-center ring-1 ring-foreground/5">
          <div className="text-2xl font-semibold tabular-nums">
            {activeCount}
          </div>
          <div className="text-xs text-muted-foreground">
            {t("m03StudentsCurrentClasses")}
          </div>
        </div>
      </div>
    </section>
  );
}

function MemberCard({
  member,
  onAction,
}: {
  member: Member;
  onAction: (kind: MemberAction) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const feeText = useFeeText();
  const day = (value: string) =>
    format.dateTime(new Date(value), {
      dateStyle: "medium",
      timeZone: member.timezone,
    });
  const current = isCurrent(member);
  const facts = [
    {
      label: t("m03StudentsJoined"),
      value: member.endedAt
        ? `${day(member.joinedAt)} – ${day(member.endedAt)}`
        : day(member.joinedAt),
    },
    {
      label: t("m03StudentsFeeSnapshot"),
      value: member.fee
        ? [
            feeText(member.fee.originalFee, member.fee.unit),
            feeChoiceText(t, member.fee.policy, member.fee.choice),
          ]
            .filter(Boolean)
            .join(" · ")
        : "—",
    },
  ];
  return (
    <article
      className={cn(
        "grid content-start gap-3 rounded-2xl border bg-card p-5 shadow-xs",
        !current && "bg-muted/30",
      )}
    >
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href={`/giaovien/lop-hoc/${member.classId}`}
            className="font-semibold break-words hover:underline"
          >
            {member.className}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <AdmissionBadge kind="Membership" status={member.status} />
            {member.status === "PAUSED" ? (
              <span className="text-xs text-muted-foreground">
                {member.keepSeat
                  ? t("m03StudentsSeatKept")
                  : t("m03StudentsSeatReleased")}
              </span>
            ) : null}
          </div>
        </div>
        {current ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("m03StudentsActionsFor", {
                    name: member.className,
                  })}
                />
              }
            >
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {member.status === "ACTIVE" ? (
                <DropdownMenuItem onClick={() => onAction("pause")}>
                  <Pause aria-hidden />
                  {t("m03StudentsPause")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={() => onAction("return")}>
                  <Play aria-hidden />
                  {t("m03StudentsReturn")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onAction("withdraw")}
              >
                <UserMinus aria-hidden />
                {t("m03StudentsWithdraw")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </header>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-xs text-muted-foreground">{fact.label}</dt>
            <dd className="font-medium">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function ChangesTimeline({
  memberships,
  onCorrect,
}: {
  memberships: Member[];
  onCorrect: (member: Member, change: Member["changes"][number]) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const rows = memberships
    .flatMap((member) => member.changes.map((change) => ({ member, change })))
    .sort((a, b) => b.change.effectiveAt.localeCompare(a.change.effectiveAt));
  if (!rows.length)
    return (
      <MascotNotice
        variant="empty"
        density="compact"
        title={t("m03StudentsNoChanges")}
      />
    );
  const status = (value: string) => t(`m03StudentsStatus_${value}`);
  return (
    <ol className="divide-y overflow-hidden rounded-2xl border bg-card shadow-xs">
      {rows.map(({ member, change }) => (
        <li
          key={change.id}
          className={cn(
            "flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4",
            change.voidedAt && "opacity-60",
          )}
        >
          <time
            dateTime={change.effectiveAt}
            className="w-28 shrink-0 text-sm font-medium tabular-nums"
          >
            {format.dateTime(new Date(change.effectiveAt), {
              dateStyle: "medium",
              timeZone: member.timezone,
            })}
          </time>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm">
              <span className="font-medium">{member.className}</span>
              {" · "}
              {change.fromStatus
                ? t("m03StudentsChangeFromTo", {
                    from: status(change.fromStatus),
                    to: status(change.toStatus),
                  })
                : status(change.toStatus)}
              {change.voidedAt ? (
                <Badge variant="outline" className="ml-2 font-normal">
                  {t("m03StudentsVoided")}
                </Badge>
              ) : null}
            </p>
            {change.reason ? (
              <p className="text-sm text-muted-foreground">{change.reason}</p>
            ) : null}
          </div>
          {!change.voidedAt ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onCorrect(member, change)}
            >
              <Undo2 aria-hidden />
              {t("m03StudentsCorrect")}
            </Button>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function MemberActionDialog({
  member,
  kind,
  onClose,
  onDone,
}: {
  member: Member;
  kind: MemberAction;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const dateId = useId();
  const title = {
    pause: "m03StudentsPauseTitle",
    return: "m03StudentsReturnTitle",
    withdraw: "m03StudentsWithdrawTitle",
  } as const;
  const hint = {
    pause: "m03StudentsPauseHint",
    return: "m03StudentsReturnHint",
    withdraw: "m03StudentsWithdrawHint",
  } as const;
  const label = {
    pause: "m03StudentsPause",
    return: "m03StudentsReturn",
    withdraw: "m03StudentsWithdraw",
  } as const;
  return (
    <ActionDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(title[kind], { name: member.className })}
      description={t(hint[kind])}
      submitLabel={t(label[kind])}
      destructive={kind === "withdraw"}
      successText={t("m03StudentsSaved")}
      onSubmit={async (form) => {
        const reason = String(form.get("reason") ?? "");
        const effectiveDate = String(form.get("effectiveDate") ?? "");
        const body =
          kind === "return"
            ? { expectedVersion: member.version, reason }
            : {
                expectedVersion: member.version,
                effectiveDate,
                reason,
                ...(kind === "pause"
                  ? { keepSeat: form.get("keepSeat") === "on" }
                  : { confirmed: true }),
              };
        const result = await apiRequest(
          `/api/m03/memberships/${member.id}/${kind}`,
          { body },
        );
        if (result.ok) onDone();
        return result;
      }}
    >
      {kind !== "return" ? (
        <Field>
          <FieldLabel htmlFor={dateId}>
            {t("m03StudentsEffectiveDate")}
          </FieldLabel>
          <Input
            id={dateId}
            type="date"
            name="effectiveDate"
            required
            defaultValue={new Date().toLocaleDateString("en-CA", {
              timeZone: member.timezone,
            })}
          />
          <FieldDescription>
            {t("m03StudentsEffectiveDateHint", { timezone: member.timezone })}
          </FieldDescription>
        </Field>
      ) : null}
      {kind === "pause" ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="keepSeat"
            defaultChecked
            className="mt-0.5 size-4 accent-primary"
          />
          <span>
            <span className="font-medium">{t("m03StudentsKeepSeat")}</span>
            <span className="block text-muted-foreground">
              {t("m03StudentsKeepSeatHint")}
            </span>
          </span>
        </label>
      ) : null}
    </ActionDialog>
  );
}

function NotesTab({
  student,
  onSaved,
}: {
  student: Student;
  onSaved: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const ids = { scope: useId(), body: useId() };
  const [scope, setScope] = useState("");
  const noteFor = (classId: string) =>
    student.notes.find((n) => n.classId === (classId || null));
  const [body, setBody] = useState(noteFor("")?.body ?? "");
  const [saving, setSaving] = useState(false);
  const prior = noteFor(scope);
  const dirty = body !== (prior?.body ?? "");

  async function save() {
    setSaving(true);
    const url = scope
      ? `/api/m03/students/${student.id}/classes/${scope}/note`
      : `/api/m03/students/${student.id}/note`;
    const result = await apiRequest(url, {
      method: "PUT",
      body: { body, expectedVersion: prior?.version ?? 0 },
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m03StudentsSaved"));
    onSaved();
  }

  return (
    <section className="grid max-w-3xl gap-4 rounded-2xl border bg-card p-5 shadow-xs">
      <p className="text-sm text-muted-foreground">
        {t("m03StudentsNotesHint")}
      </p>
      <Field>
        <FieldLabel htmlFor={ids.scope}>{t("m03StudentsNoteScope")}</FieldLabel>
        <NativeSelect
          id={ids.scope}
          className="w-full sm:w-80"
          value={scope}
          onChange={(event) => {
            setScope(event.target.value);
            setBody(noteFor(event.target.value)?.body ?? "");
          }}
        >
          <NativeSelectOption value="">
            {t("m03StudentsNoteGeneral")}
          </NativeSelectOption>
          {student.memberships.map((m) => (
            <NativeSelectOption key={m.id} value={m.classId}>
              {m.className}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor={ids.body}>{t("m03StudentsNoteBody")}</FieldLabel>
        <Textarea
          id={ids.body}
          rows={6}
          maxLength={5000}
          placeholder={t("m03StudentsNotePlaceholder")}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field>
      <div className="flex justify-end">
        <Button
          disabled={!dirty || !body.trim() || saving}
          onClick={() => void save()}
        >
          {saving ? t("formSaving") : t("m03StudentsSave")}
        </Button>
      </div>
    </section>
  );
}
