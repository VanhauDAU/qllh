"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { assignmentEditorHref } from "../shared/links";
import { ASSIGNMENTS_API, assignmentApi } from "./types";

type ClassOption = { id: string; code: string; name: string };

/** Tạo bài nháp rồi mở ngay trình soạn; bấm hai lần chỉ tạo một bài. */
export function useCreateAssignment() {
  const router = useRouter();
  const errorText = useErrorText();
  const key = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  async function create(input: { classId: string; lessonId?: string }) {
    if (pending) return false;
    setPending(true);
    key.current ??= crypto.randomUUID();
    const result = await apiRequest<{ id: string }>(ASSIGNMENTS_API, {
      body: input,
      idempotencyKey: key.current,
    });
    if (!result.ok) {
      setPending(false);
      // Lỗi mạng: giữ khóa để lần thử lại không tạo bài thứ hai.
      if (result.code !== "NETWORK_ERROR") key.current = null;
      toast.error(errorText(result.code));
      return false;
    }
    key.current = null;
    router.push(assignmentEditorHref(result.data.id));
    setPending(false);
    return true;
  }
  return { create, pending };
}

/** Chọn lớp đang dạy; dùng cho Tạo bài tập và Nhân bản sang lớp khác. */
function ClassSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations();
  const id = useId();
  const query = useApiQuery<{ items: ClassOption[] }>(
    "/api/m02/classes?status=ACTIVE&limit=100&sort=name",
  );
  const classes = query.data?.items ?? [];
  const empty = query.data && !classes.length;
  return (
    <Field>
      <FieldLabel htmlFor={id}>{t("m05AssignmentsClass")}</FieldLabel>
      <NativeSelect
        id={id}
        required
        className="w-full"
        value={value}
        disabled={!classes.length}
        onChange={(event) => onChange(event.target.value)}
      >
        <NativeSelectOption value="">
          {t("m05AssignmentsChooseClass")}
        </NativeSelectOption>
        {classes.map((item) => (
          <NativeSelectOption key={item.id} value={item.id}>
            {item.code} · {item.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {empty ? (
        <FieldDescription>{t("m05AssignmentsNoActiveClass")}</FieldDescription>
      ) : null}
    </Field>
  );
}

export function CreateAssignmentDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const [classId, setClassId] = useState("");
  const { create } = useCreateAssignment();
  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsCreate")}
      description={t("m05AssignmentsCreateHint")}
      submitLabel={t("m05AssignmentsCreateSubmit")}
      successText={false}
      reason={false}
      onSubmit={async () =>
        (await create({ classId }))
          ? { ok: true, data: null }
          : { ok: false, code: "HANDLED" }
      }
    >
      <ClassSelect value={classId} onChange={setClassId} />
    </ActionDialog>
  );
}

export function CopyAssignmentDialog({
  assignment,
  onOpenChange,
}: {
  assignment: { id: string; title: string; code: string; classId: string };
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [classId, setClassId] = useState(assignment.classId);
  const { keyFor } = useIdempotencyKey();
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsCopyTitle", {
        name: assignment.title || assignment.code,
      })}
      description={t("m05AssignmentsCopyHint")}
      submitLabel={t("m05AssignmentsCopySubmit")}
      successText={false}
      reason={false}
      onSubmit={async () => {
        const body = { classId };
        const result = await apiRequest<{ id: string; skippedFiles: number }>(
          assignmentApi(assignment.id, "/copy"),
          { body, idempotencyKey: keyFor(body) },
        );
        if (!result.ok) return result;
        if (result.data.skippedFiles)
          toast.warning(
            t("m05AssignmentsCopySkipped", {
              count: result.data.skippedFiles,
            }),
          );
        else toast.success(t("m05AssignmentsCopied"));
        router.push(assignmentEditorHref(result.data.id));
        return result;
      }}
    >
      <ClassSelect value={classId} onChange={setClassId} />
    </ActionDialog>
  );
}
