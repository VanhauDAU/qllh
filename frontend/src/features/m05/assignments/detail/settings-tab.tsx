"use client";

import { useId, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Ban, CalendarClock, SlidersHorizontal } from "lucide-react";
import { assignmentKinds, submissionForms } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { QueryLink } from "@/features/portals/shared/query-link";
import { TabScroller } from "@/features/portals/shared/tab-scroller";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { formatDate } from "@/lib/format";
import { CheckRow } from "../editor/settings-panel";
import { useAssignmentText } from "../labels";
import {
  assignmentApi,
  type AssignmentDetailView,
  type AssignmentEditorView,
} from "../types";
import type { DetailAction } from "./detail-dialogs";

const SECTIONS = [
  {
    id: "chung",
    label: "m05AssignmentsSettingsGeneral",
    icon: SlidersHorizontal,
  },
  { id: "han-nop", label: "m05AssignmentsDue", icon: CalendarClock },
  { id: "dong-bai", label: "m05AssignmentsSettingsClose", icon: Ban },
] as const;

/** Tab Cài đặt: menu mục bên trái, chỉ hiện mục đang chọn (`?muc=`). */
export function SettingsTab({
  detail,
  onAction,
}: {
  detail: AssignmentDetailView;
  onAction: (action: DetailAction) => void;
}) {
  const t = useTranslations();
  const text = useAssignmentText();
  const raw = useSearchParams().get("muc");
  const active = SECTIONS.find((item) => item.id === raw)?.id ?? "chung";
  const open = detail.writable && detail.stage === "OPEN";
  const closed = detail.writable && detail.stage === "CLOSED";
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div className="rounded-2xl border bg-card p-1.5 shadow-xs">
        <TabScroller
          label={t("m05AssignmentsSettingsSections")}
          navClassName="rounded-xl"
        >
          <ul className="flex gap-1 lg:grid">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <li key={id} className="shrink-0">
                <QueryLink
                  href={`?tab=cai-dat&muc=${id}`}
                  replace
                  aria-current={id === active ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    id === active
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  {t(label)}
                </QueryLink>
              </li>
            ))}
          </ul>
        </TabScroller>
      </div>
      {active === "chung" ? (
        <GeneralSection
          key={detail.version}
          detail={detail}
          editable={open || closed}
        />
      ) : active === "han-nop" ? (
        <DataPanel title={t("m05AssignmentsDue")}>
          <div className="grid justify-items-start gap-3 p-4 text-sm">
            <p className="text-base font-medium">
              {text.due(detail.dueAt, detail.class.timezone)}
            </p>
            {detail.dueAt ? (
              <p className="text-muted-foreground">
                {detail.allowLate
                  ? t("m05AssignmentsLateAllowed")
                  : t("m05AssignmentsLateRefused")}
              </p>
            ) : null}
            <Button
              variant="outline"
              className="min-h-11"
              disabled={!open}
              onClick={() => onAction("due")}
            >
              {t("m05AssignmentsChangeDue")}
            </Button>
          </div>
        </DataPanel>
      ) : (
        <DataPanel title={t("m05AssignmentsSettingsClose")}>
          <ul className="divide-y">
            <Row
              title={
                detail.stage === "OPEN"
                  ? t("m05AssignmentsClose")
                  : t("m05AssignmentsReopen")
              }
              hint={
                detail.stage === "OPEN"
                  ? t("m05AssignmentsCloseHint")
                  : t("m05AssignmentsReopenHint")
              }
            >
              <Button
                variant="outline"
                className="min-h-11"
                disabled={!open && !closed}
                onClick={() =>
                  onAction(detail.stage === "OPEN" ? "close" : "reopen")
                }
              >
                {detail.stage === "OPEN"
                  ? t("m05AssignmentsClose")
                  : t("m05AssignmentsReopen")}
              </Button>
            </Row>
            <Row
              title={t("m05AssignmentsWithdraw")}
              hint={t("m05AssignmentsWithdrawHint")}
            >
              <Button
                variant="destructive"
                className="min-h-11"
                disabled={!open && !closed}
                onClick={() => onAction("withdraw")}
              >
                {t("m05AssignmentsWithdraw")}
              </Button>
            </Row>
          </ul>
        </DataPanel>
      )}
    </div>
  );
}

function Row({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col items-start justify-between gap-3 p-4 text-sm sm:flex-row sm:items-center">
      <div className="max-w-prose">
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground">{hint}</p>
      </div>
      {children}
    </li>
  );
}

/** Loại, buổi, hình thức nộp: sửa được tới khi thu hồi, không báo học viên. */
function GeneralSection({
  detail,
  editable,
}: {
  detail: AssignmentDetailView;
  editable: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const errorText = useErrorText();
  const ids = useId();
  const initial = {
    kind: detail.kind,
    lessonId: detail.lesson?.id ?? "",
    allowedForms: detail.allowedForms,
  };
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  const lessons = useApiQuery<AssignmentEditorView>(
    editable ? assignmentApi(detail.id, "/draft") : null,
  ).data?.lessons;
  const options =
    lessons ??
    (detail.lesson
      ? [{ ...detail.lesson, startsAt: null as string | null }]
      : []);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);

  async function save() {
    setPending(true);
    const result = await apiRequest(assignmentApi(detail.id), {
      method: "PATCH",
      body: {
        expectedVersion: detail.version,
        kind: value.kind,
        lessonId: value.lessonId || null,
        allowedForms: value.allowedForms,
      },
    });
    setPending(false);
    if (!result.ok) toast.error(errorText(result.code));
    else toast.success(t("m05AssignmentsSettingsSaved"));
    router.refresh();
  }

  return (
    <DataPanel title={t("m05AssignmentsSettingsGeneral")}>
      <form
        className="p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset
          disabled={!editable || pending}
          className="grid max-w-xl min-w-0 gap-4"
        >
          <div className="grid gap-1.5">
            <label htmlFor={`${ids}-kind`} className="text-sm font-medium">
              {t("m05AssignmentsKind")}
            </label>
            <NativeSelect
              id={`${ids}-kind`}
              className="w-full"
              value={value.kind}
              onChange={(event) =>
                setValue({
                  ...value,
                  kind: event.target.value as typeof value.kind,
                })
              }
            >
              {assignmentKinds.map((kind) => (
                <NativeSelectOption key={kind} value={kind}>
                  {t(`m05Kind_${kind}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${ids}-lesson`} className="text-sm font-medium">
              {t("m05AssignmentsLesson")}
            </label>
            <NativeSelect
              id={`${ids}-lesson`}
              className="w-full"
              value={value.lessonId}
              onChange={(event) =>
                setValue({ ...value, lessonId: event.target.value })
              }
            >
              <NativeSelectOption value="">
                {t("m05AssignmentsNoLesson")}
              </NativeSelectOption>
              {options.map((lesson) => (
                <NativeSelectOption key={lesson.id} value={lesson.id}>
                  {[
                    lesson.code,
                    lesson.startsAt
                      ? formatDate(
                          lesson.startsAt,
                          locale,
                          detail.class.timezone,
                        )
                      : null,
                    lesson.title,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">
              {t("m05AssignmentsForms")}
            </legend>
            {submissionForms.map((form) => (
              <CheckRow
                key={form}
                label={t(`m05Form_${form}`)}
                checked={value.allowedForms.includes(form)}
                onChange={(checked) =>
                  setValue({
                    ...value,
                    allowedForms: submissionForms.filter((item) =>
                      item === form
                        ? checked
                        : value.allowedForms.includes(item),
                    ),
                  })
                }
              />
            ))}
          </fieldset>
          <Button
            type="submit"
            className="min-h-11 justify-self-start"
            disabled={!dirty || pending || !value.allowedForms.length}
          >
            {pending ? t("formSaving") : t("m05AssignmentsSave")}
          </Button>
        </fieldset>
      </form>
    </DataPanel>
  );
}
