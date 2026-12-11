"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { ComingTab } from "@/features/m02/classrooms/class-detail/simple-tabs";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { CorrectionDialog } from "./correction-dialog";
import { ReviewRequestDialog } from "./requests-table";
import { AttendanceTab } from "./detail/attendance-tab";
import { ChangesTab } from "./detail/changes-tab";
import { ClassesTab } from "./detail/classes-tab";
import { FeesTab } from "./detail/fees-tab";
import { MemberActionDialog } from "./detail/member-action-dialog";
import { NotesTab } from "./detail/notes-tab";
import { OverviewTab } from "./detail/overview-tab";
import { StudentHero } from "./detail/student-hero";
import { TagsDialog } from "./detail/tags-dialog";
import {
  isCurrent,
  STUDENT_TABS,
  type Member,
  type MemberAction,
  type PendingRequest,
  type Student,
} from "./detail/types";

export type { Member } from "./detail/types";

/**
 * Trang chi tiết học viên (giáo viên) theo mẫu chi tiết lớp: đầu trang (danh
 * tính, thông tin nhanh, một nút chính), 8 tab một mục đích (STUDENT-044):
 * Tổng quan, Lớp đang học, Lớp đã học, Điểm danh, Bài tập (sắp có), Học phí,
 * Ghi chú riêng, Lịch sử thay đổi. Tab đọc từ URL phía client.
 */
export function StudentDetailScreen({ studentId }: { studentId: string }) {
  const t = useTranslations();
  const errorText = useErrorText();
  const tab = useSearchParams().get("tab") ?? undefined;
  const studentQuery = useApiQuery<Student>(`/api/m03/students/${studentId}`);
  const student = studentQuery.data ?? null;
  const [action, setAction] = useState<{
    member: Member;
    kind: MemberAction;
  } | null>(null);
  const [review, setReview] = useState<{
    request: PendingRequest;
    decision: "approve" | "reject";
  } | null>(null);
  const [correction, setCorrection] = useState<{
    member: Member;
    change: Member["changes"][number];
  } | null>(null);
  const [editingTags, setEditingTags] = useState(false);
  const load = () => void studentQuery.refetch();

  const back = (
    <BackButton
      fallbackHref="/giaovien/hoc-vien"
      fallbackLabel={t("m03StudentsTitle")}
    />
  );
  if (!student && studentQuery.isPending)
    return (
      <div>
        {back}
        <MascotLoader active layout="page" />
      </div>
    );
  if (!student)
    return (
      <div>
        {back}
        <MascotNotice
          variant="error"
          title={errorText(studentQuery.error?.code ?? "NOT_FOUND")}
          action={<Button onClick={load}>{t("retry")}</Button>}
        />
      </div>
    );

  const currentCount = student.memberships.filter(isCurrent).length;
  const pastCount = student.memberships.length - currentCount;
  const changeCount = student.memberships.reduce(
    (n, m) => n + m.changes.length,
    0,
  );
  const badges: Partial<Record<(typeof STUDENT_TABS)[number]["id"], string>> = {
    ...(student.requests.length
      ? { "tong-quan": String(student.requests.length) }
      : {}),
    ...(currentCount ? { "lop-hoc": String(currentCount) } : {}),
    ...(pastCount ? { "lop-da-hoc": String(pastCount) } : {}),
    "bai-tap": t("m03StudentsComing"),
    ...(changeCount ? { "thay-doi": String(changeCount) } : {}),
  };
  const tabs = STUDENT_TABS.map((item) => ({
    id: item.id,
    label: t(item.label),
    icon: item.icon,
    badge: badges[item.id],
  }));
  const active = pickTab(tabs, tab);
  const openAction = (member: Member, kind: MemberAction) =>
    setAction({ member, kind });

  return (
    <div>
      {back}
      <StudentHero student={student} onEditTags={() => setEditingTags(true)} />
      <SectionTabs
        tabs={tabs}
        active={active}
        label={t("m03StudentsTitle")}
        variant="pills"
        shallow
      />
      {active === "tong-quan" ? (
        <OverviewTab
          student={student}
          onReview={(request, decision) => setReview({ request, decision })}
          onAction={openAction}
        />
      ) : null}
      {active === "lop-hoc" ? (
        <ClassesTab members={student.memberships} onAction={openAction} />
      ) : null}
      {active === "lop-da-hoc" ? (
        <ClassesTab members={student.memberships} past onAction={openAction} />
      ) : null}
      {active === "diem-danh" ? <AttendanceTab student={student} /> : null}
      {active === "bai-tap" ? (
        <ComingTab compact description={t("m03StudentsAssignmentsComing")} />
      ) : null}
      {active === "hoc-phi" ? <FeesTab members={student.memberships} /> : null}
      {active === "ghi-chu" ? (
        <NotesTab key={student.id} student={student} onSaved={load} />
      ) : null}
      {active === "thay-doi" ? (
        <ChangesTab
          memberships={student.memberships}
          onCorrect={(member, change) => setCorrection({ member, change })}
        />
      ) : null}

      {action ? (
        <MemberActionDialog
          member={action.member}
          kind={action.kind}
          onClose={() => setAction(null)}
          onDone={load}
        />
      ) : null}
      {review ? (
        <ReviewRequestDialog
          request={review.request}
          studentName={student.name}
          decision={review.decision}
          onClose={() => setReview(null)}
          onDone={load}
        />
      ) : null}
      {correction ? (
        <CorrectionDialog
          member={correction.member}
          change={correction.change}
          onClose={() => setCorrection(null)}
          onDone={load}
        />
      ) : null}
      {editingTags ? (
        <TagsDialog
          student={student}
          onClose={() => setEditingTags(false)}
          onDone={load}
        />
      ) : null}
    </div>
  );
}
