import type { MembershipStatus } from "@qllh/domain";

/**
 * Bảng ca dùng chung cho `statusAt`/`episodeWindow` (TypeScript) và
 * `m03_status_at`/`member_lessons` (SQL) — hai bên phải cho cùng kết quả
 * (thiết kế M03 mục 8.1). `visible` = buổi bắt đầu lúc `at` có trong lịch
 * của học viên (khoảng hiệu lực).
 */
export type EligibilityCase = {
  name: string;
  changes: Array<{
    toStatus: MembershipStatus;
    at: string;
    recordedAt?: string;
    voided?: boolean;
  }>;
  probes: Array<{
    at: string;
    status: MembershipStatus | null;
    visible: boolean;
  }>;
};

export const ELIGIBILITY_CASES: EligibilityCase[] = [
  {
    name: "active member sees lessons from joining, not before",
    changes: [{ toStatus: "ACTIVE", at: "2026-12-01T00:00:00Z" }],
    probes: [
      { at: "2026-11-30T23:59:00Z", status: null, visible: false },
      { at: "2026-12-01T00:00:00Z", status: "ACTIVE", visible: true },
      { at: "2027-03-01T12:00:00Z", status: "ACTIVE", visible: true },
    ],
  },
  {
    name: "paused member still sees lessons but is not eligible",
    changes: [
      { toStatus: "ACTIVE", at: "2026-12-01T00:00:00Z" },
      { toStatus: "PAUSED", at: "2026-12-10T00:00:00Z" },
    ],
    probes: [
      { at: "2026-12-09T12:00:00Z", status: "ACTIVE", visible: true },
      { at: "2026-12-10T00:00:00Z", status: "PAUSED", visible: true },
      { at: "2026-12-20T12:00:00Z", status: "PAUSED", visible: true },
    ],
  },
  {
    name: "withdrawn member keeps only lessons before leaving",
    changes: [
      { toStatus: "ACTIVE", at: "2026-12-01T00:00:00Z" },
      { toStatus: "WITHDRAWN", at: "2026-12-15T00:00:00Z" },
    ],
    probes: [
      { at: "2026-12-14T12:00:00Z", status: "ACTIVE", visible: true },
      { at: "2026-12-15T00:00:00Z", status: "WITHDRAWN", visible: false },
    ],
  },
  {
    name: "reopened class restores the open-ended window",
    changes: [
      { toStatus: "ACTIVE", at: "2026-12-01T00:00:00Z" },
      { toStatus: "COMPLETED", at: "2026-12-20T00:00:00Z" },
      { toStatus: "ACTIVE", at: "2026-12-22T00:00:00Z" },
    ],
    probes: [
      { at: "2026-12-21T00:00:00Z", status: "COMPLETED", visible: true },
      { at: "2026-12-23T00:00:00Z", status: "ACTIVE", visible: true },
    ],
  },
  {
    name: "voided change is ignored (history correction)",
    changes: [
      { toStatus: "ACTIVE", at: "2026-12-01T00:00:00Z" },
      { toStatus: "PAUSED", at: "2026-12-05T00:00:00Z", voided: true },
    ],
    probes: [{ at: "2026-12-06T00:00:00Z", status: "ACTIVE", visible: true }],
  },
  {
    name: "same effective time resolves by recording order",
    changes: [
      { toStatus: "ACTIVE", at: "2026-12-01T00:00:00Z" },
      {
        toStatus: "PAUSED",
        at: "2026-12-05T00:00:00Z",
        recordedAt: "2026-12-05T01:00:00Z",
      },
      {
        toStatus: "ACTIVE",
        at: "2026-12-05T00:00:00Z",
        recordedAt: "2026-12-05T02:00:00Z",
      },
    ],
    probes: [{ at: "2026-12-05T00:00:00Z", status: "ACTIVE", visible: true }],
  },
];
