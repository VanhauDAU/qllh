import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import {
  canSubmit,
  classAllows,
  effectiveDue,
  formatGrade,
  hasTwoDecimals,
  isOverdue,
  M05_SETTING_BOUNDS,
  M05_SETTING_DEFAULTS,
  m05ErrorCodes,
  m05LinkSchema,
  officialGrade,
  plainText,
  submissionLabel,
  submissionLabels,
  validateGrade,
  validGradeConfig,
  type DeadlineState,
  type M05SettingKey,
} from "@qllh/domain";
import { messages } from "../../frontend/i18n/src/index";
import { m05Assignments } from "../../frontend/i18n/src/m05-assignments";
import { m05Errors } from "../../frontend/i18n/src/m05-errors";
import { m05Grading } from "../../frontend/i18n/src/m05-grading";
import { m05Shared } from "../../frontend/i18n/src/m05-shared";
import { m05Submissions } from "../../frontend/i18n/src/m05-submissions";
import { uploadApi } from "../../frontend/src/features/m04/shared/upload-transport";
import { notificationMessage } from "../../frontend/src/features/realtime/catalog";
import { pickRecordingFormat } from "../../frontend/src/features/m05/shared/recording";

const NOW = new Date("2026-12-15T10:00:00Z");
const PAST = new Date(NOW.getTime() - 1000);
const FUTURE = new Date(NOW.getTime() + 1000);

function state(patch: Partial<DeadlineState> = {}): DeadlineState {
  return {
    workspaceStatus: "ACTIVE",
    classStatus: "ACTIVE",
    membershipStatus: "ACTIVE",
    assignment: { status: "PUBLISHED", dueAt: FUTURE, allowLate: false },
    target: { individualDueAt: null, revokedAt: null },
    openResubmit: null,
    submittedInTurn: false,
    returnedInTurn: false,
    replacementCount: 0,
    maxReplacements: 20,
    ...patch,
  };
}
const open = (dueAt: Date | null, allowLate = false) => ({
  status: "PUBLISHED",
  dueAt,
  allowLate,
});

describe("hạn nộp (thiết kế 8.4)", () => {
  it("ưu tiên hạn nộp lại, rồi hạn riêng, rồi hạn chung; null là không hạn", () => {
    const target = { individualDueAt: FUTURE };
    expect(effectiveDue(target, { dueAt: PAST }, null)).toEqual(FUTURE);
    expect(
      effectiveDue({ individualDueAt: null }, { dueAt: PAST }, null),
    ).toEqual(PAST);
    expect(effectiveDue(target, { dueAt: PAST }, { dueAt: null })).toBeNull();
  });

  it("đúng giây hết hạn vẫn là đúng hạn", () => {
    expect(canSubmit(state({ assignment: open(NOW) }), NOW)).toMatchObject({
      allowed: true,
      late: false,
    });
    expect(canSubmit(state({ assignment: open(PAST) }), NOW)).toMatchObject({
      allowed: false,
      reason: "DEADLINE_PASSED",
    });
  });

  it("nộp muộn chỉ một lần khi giáo viên cho phép", () => {
    const assignment = open(PAST, true);
    expect(canSubmit(state({ assignment }), NOW)).toMatchObject({
      allowed: true,
      late: true,
      replaces: false,
    });
    expect(
      canSubmit(state({ assignment, submittedInTurn: true }), NOW).reason,
    ).toBe("ALREADY_SUBMITTED_LATE");
  });

  it("thay bài: trong hạn, chưa trả kết quả, chưa quá số lần", () => {
    const sent = { submittedInTurn: true };
    expect(canSubmit(state(sent), NOW)).toMatchObject({
      allowed: true,
      replaces: true,
    });
    expect(
      canSubmit(state({ ...sent, returnedInTurn: true }), NOW).reason,
    ).toBe("RETURNED_NEEDS_RESUBMIT");
    expect(
      canSubmit(state({ ...sent, replacementCount: 20 }), NOW).reason,
    ).toBe("REPLACEMENT_LIMIT");
  });

  it.each([
    [{ workspaceStatus: "LOCKED" }, "WORKSPACE_LOCKED"],
    [{ classStatus: "COMPLETED" }, "CLASS_NOT_ACTIVE"],
    [{ membershipStatus: "PAUSED" }, "MEMBER_NOT_ACTIVE"],
    [{ target: { individualDueAt: null, revokedAt: PAST } }, "TARGET_REVOKED"],
    [
      { assignment: { ...open(FUTURE), status: "CLOSED" } },
      "ASSIGNMENT_CLOSED",
    ],
  ] as const)("chặn %j", (patch, reason) => {
    expect(canSubmit(state(patch as Partial<DeadlineState>), NOW).reason).toBe(
      reason,
    );
  });

  it("bài không hạn không bao giờ quá hạn", () => {
    expect(isOverdue(state({ assignment: open(null) }), NOW)).toBe(false);
    expect(isOverdue(state({ assignment: open(PAST) }), NOW)).toBe(true);
  });

  it("nhãn trạng thái", () => {
    const label = (patch: Partial<DeadlineState>, late = false, ret = false) =>
      submissionLabel({ ...state(patch), late, returned: ret }, NOW);
    expect(label({})).toBe("NOT_SUBMITTED");
    expect(label({ assignment: open(PAST) })).toBe("OVERDUE");
    expect(label({ openResubmit: { dueAt: null } })).toBe("RESUBMIT");
    expect(label({ submittedInTurn: true })).toBe("SUBMITTED");
    expect(label({ submittedInTurn: true }, true)).toBe("SUBMITTED_LATE");
    expect(label({ submittedInTurn: true }, true, true)).toBe("RETURNED");
  });
});

describe("điểm (thiết kế 8.10)", () => {
  const numeric = { mode: "NUMERIC", maxScore: 10 } as const;

  it("điểm số: 0 hợp lệ, thiếu điểm không được trả, không nhận 3 chữ số thập phân", () => {
    expect(validateGrade(numeric, { score: 0 })).toBeNull();
    expect(validateGrade(numeric, {})).toMatchObject({ missing: "SCORE" });
    expect(validateGrade(numeric, {}, { complete: false })).toBeNull();
    for (const score of [-0.01, 10.01, 7.125])
      expect(validateGrade(numeric, { score })?.code).toBe(
        "SCORE_OUT_OF_RANGE",
      );
    expect(hasTwoDecimals(0.29)).toBe(true);
  });

  it("đạt/chưa đạt và chỉ nhận xét không có điểm", () => {
    const pass = { mode: "PASS_FAIL", maxScore: null } as const;
    const comment = { mode: "FEEDBACK_ONLY", maxScore: null } as const;
    expect(validateGrade(pass, { passed: false })).toBeNull();
    expect(validateGrade(pass, {})).toMatchObject({ missing: "PASSED" });
    expect(validateGrade(comment, { feedback: "  " })).toMatchObject({
      missing: "FEEDBACK",
    });
    expect(validateGrade(comment, { score: 5 })?.code).toBe(
      "GRADE_MODE_MISMATCH",
    );
    expect(validGradeConfig({ mode: "NUMERIC", maxScore: 0 })).toBe(false);
    expect(validGradeConfig({ mode: "PASS_FAIL", maxScore: 10 })).toBe(false);
  });

  it("điểm chính thức: lần nộp mới nhất có bản đã trả; bỏ qua nháp và lần bị thay", () => {
    const g = (id: string, number: number, state: string) => ({
      id,
      number,
      state,
    });
    expect(
      officialGrade([
        { number: 1, state: "RETAINED", grades: [g("a", 1, "RETURNED")] },
        { number: 2, state: "SUBMITTED", grades: [g("b", 1, "DRAFT")] },
      ])?.id,
    ).toBe("a");
    expect(
      officialGrade([
        { number: 1, state: "RETAINED", grades: [g("a", 1, "RETURNED")] },
        {
          number: 2,
          state: "SUBMITTED",
          grades: [g("b", 1, "RETURNED"), g("c", 2, "RETURNED")],
        },
      ])?.id,
    ).toBe("c");
    expect(
      officialGrade([
        { number: 1, state: "SUPERSEDED", grades: [g("a", 1, "RETURNED")] },
      ]),
    ).toBeNull();
  });

  it("luôn kèm thang điểm, không làm tròn", () => {
    expect(
      formatGrade({
        mode: "NUMERIC",
        score: "8.50",
        maxScore: "10.00",
        passed: null,
      }),
    ).toEqual({ kind: "SCORE", text: "8.5/10" });
  });
});

describe("nhập liệu, cấu hình, quyền theo lớp", () => {
  it("văn bản giữ xuống dòng, bỏ ký tự điều khiển; liên kết chỉ https", () => {
    expect(plainText(50).parse("a\r\nb\u0000c\td")).toBe("a\nbc\td");
    expect(
      m05LinkSchema.safeParse({ url: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(m05LinkSchema.safeParse({ url: "http://a.vn" }).success).toBe(false);
  });

  it("mặc định nằm trong biên; dung lượng không vượt quy tắc lưu trữ V1", () => {
    for (const key of Object.keys(M05_SETTING_DEFAULTS) as M05SettingKey[]) {
      const [min, max] = M05_SETTING_BOUNDS[key];
      expect(M05_SETTING_DEFAULTS[key], key).toBeGreaterThanOrEqual(min);
      expect(M05_SETTING_DEFAULTS[key], key).toBeLessThanOrEqual(max);
    }
    expect(M05_SETTING_BOUNDS["submission.max_file_bytes"][1]).toBe(50_000_000);
    expect(M05_SETTING_BOUNDS["submission.max_total_bytes"][1]).toBe(
      150_000_000,
    );
  });

  it("chấm được sau khi lớp kết thúc, không giao bài mới", () => {
    expect(classAllows("assignments", "ACTIVE")).toBe(true);
    expect(classAllows("assignments", "COMPLETED")).toBe(false);
    expect(classAllows("grading", "COMPLETED")).toBe(true);
    expect(classAllows("grading", "ARCHIVED")).toBe(false);
  });
});

describe("chữ và giao diện dùng chung", () => {
  const locales = ["vi", "en", "zh-CN"] as const;

  it("mọi phần M05 có cùng khóa ở ba ngôn ngữ", () => {
    for (const part of [
      m05Errors,
      m05Shared,
      m05Assignments,
      m05Submissions,
      m05Grading,
    ]) {
      const keys = Object.keys(part.vi).sort();
      expect(Object.keys(part.en).sort()).toEqual(keys);
      expect(Object.keys(part["zh-CN"]).sort()).toEqual(keys);
    }
  });

  it("mọi mã lỗi, nhãn trạng thái và cấu hình đều có chữ", () => {
    const keys = [
      ...m05ErrorCodes.map((item) => `err_${item}`),
      ...submissionLabels.map((item) => `m05SubmissionState_${item}`),
      ...[...Object.keys(M05_SETTING_DEFAULTS), "assignment.reminders_enabled"]
        .map((item) => item.replace(".", "_"))
        .map((item) => `m05Setting_${item}`),
    ];
    for (const locale of locales)
      for (const key of keys)
        expect(
          messages[locale][key as keyof typeof messages.vi],
          `${locale}:${key}`,
        ).toBeTruthy();
  });

  it("tệp bài nộp đi đường API của học viên", () => {
    expect(uploadApi("SUBMISSION_FILE")).toBe("/api/m05/me/uploads");
    expect(uploadApi("GRADE_FILE")).toBe("/api/m04/uploads");
  });

  it("chọn định dạng ghi âm kho nhận được", () => {
    const only =
      (...types: string[]) =>
      (mime: string) =>
        types.includes(mime);
    expect(pickRecordingFormat(only("audio/mp4", "audio/webm"))).toMatchObject({
      extension: "m4a",
      fileMime: "audio/mp4",
    });
    expect(pickRecordingFormat(only("audio/webm"))).toMatchObject({
      extension: "webm",
      fileMime: "video/webm",
    });
    expect(pickRecordingFormat(only())).toBeNull();
    expect(pickRecordingFormat(null)).toBeNull();
  });
});

describe("chữ thông báo", () => {
  it("giao bài: một bài có mã, nhiều bài có số, cả ba ngôn ngữ", () => {
    for (const locale of ["vi", "en", "zh-CN"] as const) {
      const t = createTranslator({ locale, messages: messages[locale] });
      const text = (code: string | null, count: number | null) =>
        notificationMessage(t as never, () => "", {
          kind: "assignment_published",
          params: { className: "A1", code, count },
        });
      expect(text("BT0001", null)).toContain("BT0001");
      expect(text(null, 3)).toMatch(/A1.*3/);
      expect(text(null, 3)).not.toContain("null");
    }
  });
});
