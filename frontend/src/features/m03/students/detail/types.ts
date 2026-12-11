import {
  BookCheck,
  ClipboardCheck,
  History,
  LayoutGrid,
  NotebookPen,
  School,
  ScrollText,
  Wallet,
} from "lucide-react";
import type { FeeChoice, FeePolicy, FeeUnit } from "@qllh/domain/client";
import type { AttendanceSummary } from "../student-parts";

export type Member = {
  id: string;
  classId: string;
  classCode: string;
  className: string;
  timezone: string;
  classStatus: string;
  status: string;
  keepSeat: boolean;
  joinedAt: string;
  endedAt: string | null;
  expectedReturnAt: string | null;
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
  attendance: AttendanceSummary | null;
};

export type PendingRequest = {
  id: string;
  membershipId: string;
  kind: "PAUSE" | "RETURN" | "WITHDRAW";
  version: number;
  reason: string | null;
  requestedStart: string | null;
  expectedReturn: string | null;
  createdAt: string;
};

export type Student = {
  id: string;
  code: string;
  name: string;
  chineseName: string | null;
  email: string | null;
  joinedAt: string;
  memberships: Member[];
  tags: { id: string; label: string }[];
  notes: {
    id: string;
    classId: string | null;
    body: string;
    version: number;
    updatedAt: string;
  }[];
  attendance: AttendanceSummary | null;
  requests: PendingRequest[];
};

export type MemberAction = "pause" | "return" | "withdraw";

export const isCurrent = (m: Member) =>
  m.status === "ACTIVE" || m.status === "PAUSED";

/** Tám tab theo STUDENT-044 (thiết kế M03 mục 16), mỗi tab một mục đích. */
export const STUDENT_TABS = [
  { id: "tong-quan", label: "m03StudentsOverview", icon: LayoutGrid },
  { id: "lop-hoc", label: "m03StudentsCurrentClasses", icon: School },
  { id: "lop-da-hoc", label: "m03StudentsPastClasses", icon: History },
  { id: "diem-danh", label: "m03StudentsAttendance", icon: ClipboardCheck },
  { id: "bai-tap", label: "m03StudentsAssignments", icon: BookCheck },
  { id: "hoc-phi", label: "m03StudentsTuition", icon: Wallet },
  { id: "ghi-chu", label: "m03StudentsNotes", icon: NotebookPen },
  { id: "thay-doi", label: "m03StudentsChanges", icon: ScrollText },
] as const;

export type StudentTab = (typeof STUDENT_TABS)[number]["id"];

export const tabHref = (tab: StudentTab, extra?: Record<string, string>) =>
  `?${new URLSearchParams({ tab, ...extra })}`;
