import { describe, expect, it } from "vitest";
import {
  PROGRAM_PUBLICATION_LIMITS as L,
  programContentStatus,
  programEffectiveVisible,
  programExecuteSchema,
  programLessonState,
  programPolicySchema,
  programPreviewSchema,
  programPublicContent,
  programPublicIsEmpty,
  programReleaseDueAt,
  programReleaseIssue,
  programReleaseSchema,
  programRetryDelayMinutes,
  sameProgramPublicContent,
  syllabusPreviewSchema,
} from "@qllh/domain";
import {
  filterLessons,
  lessonState,
  programCounts,
  type LessonFilter,
} from "../../frontend/src/features/m04/program/publication/lesson-state";
import type { ProgramLesson } from "../../frontend/src/features/m04/program/types";

const content = (over: Record<string, string> = {}) => ({
  title: "Bài 1",
  objectives: "",
  content: "Từ vựng",
  preparation: "",
  studentNotes: "",
  ...over,
});

describe("công bố chương trình — nội dung công khai (D02, D03)", () => {
  it("chỉ lấy năm trường, không mang theo bước dạy hay ghi chú riêng", () => {
    const source = {
      ...content(),
      teacherNote: "BÍ MẬT",
      steps: [{ title: "KÍN" }],
    };
    const result = programPublicContent(source);
    expect(Object.keys(result).sort()).toEqual(
      ["content", "objectives", "preparation", "studentNotes", "title"].sort(),
    );
    expect(JSON.stringify(result)).not.toMatch(/BÍ MẬT|KÍN/);
  });

  it("chuẩn hóa xuống dòng và khoảng trắng hai đầu khi so sánh", () => {
    expect(
      sameProgramPublicContent(
        content({ content: "a\r\n\r\nb  " }),
        content({ content: " a\n\nb" }),
      ),
    ).toBe(true);
    expect(
      sameProgramPublicContent(
        content({ content: "a\n\nb" }),
        content({ content: "a\nb" }),
      ),
    ).toBe(false);
  });

  it("trống khi cả năm trường chỉ có khoảng trắng", () => {
    expect(
      programPublicIsEmpty(content({ title: " \r\n ", content: "\t" })),
    ).toBe(true);
    expect(programPublicIsEmpty(content({ title: "", content: "x" }))).toBe(
      false,
    );
  });
});

describe("công bố chương trình — mốc mở", () => {
  const startsAt = new Date("2026-12-20T11:00:00Z");
  const scheduled = { startsAt, status: "SCHEDULED", completedAt: null };

  it("tính theo giờ bắt đầu hiện tại của buổi", () => {
    expect(
      programReleaseDueAt(
        { mode: "BEFORE_START", offsetMinutes: 1440 },
        scheduled,
      ),
    ).toEqual(new Date("2026-12-19T11:00:00Z"));
    expect(programReleaseDueAt({ mode: "AT_START" }, scheduled)).toEqual(
      startsAt,
    );
    const fixedAt = new Date("2026-12-18T01:00:00Z");
    expect(
      programReleaseDueAt({ mode: "FIXED_TIME", fixedAt }, scheduled),
    ).toEqual(fixedAt);
  });

  it("khi hoàn thành: chưa có mốc cho tới lúc buổi thật sự hoàn thành", () => {
    expect(
      programReleaseDueAt({ mode: "ON_COMPLETION" }, scheduled),
    ).toBeNull();
    const completedAt = new Date("2026-12-20T12:34:00Z");
    expect(
      programReleaseDueAt(
        { mode: "ON_COMPLETION" },
        { startsAt, status: "COMPLETED", completedAt },
      ),
    ).toEqual(completedAt);
  });

  it("giãn cách thử lại tăng gấp đôi, tối đa 30 phút", () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(programRetryDelayMinutes)).toEqual([
      1, 2, 4, 8, 16, 30, 30,
    ]);
  });
});

describe("công bố chương trình — trạng thái dẫn xuất", () => {
  const now = new Date("2026-12-12T00:00:00Z");
  const open = { status: "SCHEDULED", publishedAt: now };

  it("chỉ mở khi đang hiện, buổi còn hiệu lực và lịch đã công bố", () => {
    expect(programEffectiveVisible("VISIBLE", open)).toBe(true);
    expect(programEffectiveVisible("HIDDEN", open)).toBe(false);
    expect(
      programEffectiveVisible("VISIBLE", { ...open, status: "CANCELLED" }),
    ).toBe(false);
    expect(
      programEffectiveVisible("VISIBLE", { ...open, publishedAt: null }),
    ).toBe(false);
  });

  it("học viên: qua mốc mà worker chưa chạy thì vẫn chưa mở", () => {
    const at = (ms: number) => ({
      mode: "AT_START" as const,
      dueAt: new Date(now.getTime() + ms),
    });
    expect(programContentStatus(true, at(1), now)).toBe("OPEN");
    expect(programContentStatus(false, null, now)).toBe("LOCKED");
    expect(programContentStatus(false, at(1), now)).toBe("SCHEDULED");
    expect(programContentStatus(false, at(0), now)).toBe("WAITING_PROCESSING");
    expect(
      programContentStatus(false, { mode: "ON_COMPLETION", dueAt: null }, now),
    ).toBe("WAITING_COMPLETION");
  });

  it("nhãn giáo viên theo bảng trạng thái", () => {
    const state = (over: Partial<Parameters<typeof programLessonState>[0]>) =>
      programLessonState({
        lesson: open,
        visibility: "NEVER",
        hasPending: false,
        hasUnpublishedChanges: false,
        ...over,
      });
    expect(state({})).toBe("NEVER");
    expect(state({ hasPending: true })).toBe("SCHEDULED");
    expect(state({ visibility: "VISIBLE" })).toBe("VISIBLE");
    expect(state({ visibility: "VISIBLE", hasUnpublishedChanges: true })).toBe(
      "VISIBLE_CHANGED",
    );
    expect(state({ visibility: "VISIBLE", hasPending: true })).toBe(
      "VISIBLE_SCHEDULED",
    );
    expect(state({ visibility: "HIDDEN" })).toBe("HIDDEN");
    expect(state({ lesson: { status: "DRAFT", publishedAt: null } })).toBe(
      "LESSON_DRAFT",
    );
    expect(
      state({
        visibility: "VISIBLE",
        lesson: { status: "CANCELLED", publishedAt: now },
      }),
    ).toBe("LESSON_CANCELLED");
  });

  it("báo sự cố khi hệ thống hủy, không báo khi giáo viên tự hủy", () => {
    const last = (status: "FAILED" | "CANCELLED", reasonCode: string) => ({
      status,
      reasonCode,
      finishedAt: "2026-12-11T00:00:00Z",
    });
    expect(programReleaseIssue(last("FAILED", "RETRY_EXHAUSTED"), null)).toBe(
      true,
    );
    expect(
      programReleaseIssue(last("CANCELLED", "LESSON_CANCELLED"), null),
    ).toBe(true);
    expect(programReleaseIssue(last("CANCELLED", "USER_CANCELLED"), null)).toBe(
      false,
    );
    // Đã công bố lại sau sự cố thì thôi báo.
    expect(
      programReleaseIssue(
        last("FAILED", "RETRY_EXHAUSTED"),
        "2026-12-11T01:00:00Z",
      ),
    ).toBe(false);
  });
});

describe("công bố chương trình — schema lệnh", () => {
  const item = (lessonId = "l1") => ({
    lessonId,
    expectedDraftVersion: 1,
    expectedPublicationVersion: 0,
    expectedLessonVersion: 1,
  });

  it("mốc mở: giới hạn số phút, giờ hợp lệ, không nhận khóa lạ", () => {
    const ok = (value: unknown) =>
      programReleaseSchema.safeParse(value).success;
    expect(ok({ mode: "BEFORE_START", offsetMinutes: 1 })).toBe(true);
    expect(
      ok({ mode: "BEFORE_START", offsetMinutes: L.offsetMinutesMax }),
    ).toBe(true);
    for (const offsetMinutes of [0, 1.5, L.offsetMinutesMax + 1])
      expect(ok({ mode: "BEFORE_START", offsetMinutes })).toBe(false);
    const fixed = { mode: "FIXED_TIME", localDate: "2026-12-20" };
    expect(ok({ ...fixed, localTime: "18:30" })).toBe(true);
    expect(ok({ ...fixed, localTime: "24:00" })).toBe(false);
    expect(ok({ mode: "AT_START", dueAt: "2026-12-20T00:00:00Z" })).toBe(false);
  });

  it("chỉ SCHEDULE/RESCHEDULE nhận mốc; lệnh chốt bản phải có phiên bản soạn", () => {
    const ok = (value: unknown) =>
      programPreviewSchema.safeParse(value).success;
    const release = { mode: "AT_START" };
    expect(ok({ action: "PUBLISH_NOW", items: [item()] })).toBe(true);
    expect(ok({ action: "PUBLISH_NOW", items: [item()], release })).toBe(false);
    expect(ok({ action: "SCHEDULE", items: [item()], release })).toBe(true);
    expect(ok({ action: "SCHEDULE", items: [item()] })).toBe(false);
    const noDraft = { ...item(), expectedDraftVersion: undefined };
    expect(ok({ action: "PUBLISH_NOW", items: [noDraft] })).toBe(false);
    expect(ok({ action: "HIDE", items: [noDraft] })).toBe(true);
  });

  it("từ 1 tới 50 buổi, không trùng; thực hiện phải kèm mã xem trước", () => {
    const of = (items: unknown[]) =>
      programPreviewSchema.safeParse({ action: "PUBLISH_NOW", items }).success;
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => item(`l${index}`));
    expect(of([])).toBe(false);
    expect(of(many(L.batchMax))).toBe(true);
    expect(of(many(L.batchMax + 1))).toBe(false);
    expect(of([item(), item()])).toBe(false);
    expect(
      programExecuteSchema.safeParse({ action: "HIDE", items: [item()] })
        .success,
    ).toBe(false);
  });

  it("mặc định của lớp: số phút chỉ đi với BEFORE_START, không có giờ cố định", () => {
    const ok = (value: object) =>
      programPolicySchema.safeParse({ expectedVersion: 0, ...value }).success;
    expect(ok({ defaultMode: "MANUAL" })).toBe(true);
    expect(ok({ defaultMode: "MANUAL", defaultOffsetMinutes: 60 })).toBe(false);
    expect(ok({ defaultMode: "BEFORE_START" })).toBe(false);
    expect(ok({ defaultMode: "BEFORE_START", defaultOffsetMinutes: 60 })).toBe(
      true,
    );
    expect(ok({ defaultMode: "FIXED_TIME" })).toBe(false);
  });

  it("tổng quan: công bố phải kèm phiên bản bản soạn", () => {
    const base = { expectedPublicationVersion: 0, expectedClassVersion: 1 };
    const ok = (value: object) =>
      syllabusPreviewSchema.safeParse({ ...base, ...value }).success;
    expect(ok({ action: "PUBLISH_NOW" })).toBe(false);
    expect(ok({ action: "PUBLISH_NOW", expectedSyllabusVersion: 1 })).toBe(
      true,
    );
    expect(ok({ action: "HIDE" })).toBe(true);
  });
});

describe("công bố chương trình — danh sách buổi của giáo viên", () => {
  const now = Date.parse("2026-12-12T00:00:00Z");
  type Over = Partial<Omit<ProgramLesson, "publication">> & {
    publication?: Partial<ProgramLesson["publication"]>;
  };
  const lesson = (code: string, over: Over = {}): ProgramLesson => ({
    id: code,
    code,
    title: null,
    kind: "REGULAR",
    status: "SCHEDULED",
    startsAt: "2026-12-20T11:00:00Z",
    endsAt: "2026-12-20T12:30:00Z",
    timezone: "Asia/Ho_Chi_Minh",
    documentCount: 0,
    publishedAt: "2026-12-01T00:00:00Z",
    version: 1,
    planVersion: 1,
    plan: { title: "", stepCount: 0, minutes: 0, updatedAt: null },
    hasPublicText: true,
    ...over,
    publication: {
      visibility: "NEVER",
      version: 0,
      publishedAt: null,
      revisionNo: null,
      hasUnpublishedChanges: false,
      pending: null,
      issue: null,
      ...over.publication,
    },
  });
  const pending = {
    mode: "AT_START" as const,
    offsetMinutes: null,
    dueAt: "2026-12-20T11:00:00Z",
    revisionNo: 1,
    frozenAt: "2026-12-10T00:00:00Z",
    differsFromDraft: false,
  };
  const lessons = [
    lesson("B001", {
      plan: { title: "Hỏi đường", stepCount: 0, minutes: 0, updatedAt: null },
      endsAt: "2026-12-05T12:30:00Z",
      publication: { visibility: "VISIBLE" },
    }),
    lesson("B002", {
      publication: {
        visibility: "VISIBLE",
        hasUnpublishedChanges: true,
        pending,
      },
    }),
    lesson("B003", { publication: { visibility: "HIDDEN" } }),
    lesson("B004", { plan: null }),
    lesson("B005", { status: "DRAFT", publishedAt: null }),
    lesson("B006", {
      status: "CANCELLED",
      publication: {
        visibility: "VISIBLE",
        issue: {
          status: "CANCELLED",
          reasonCode: "LESSON_CANCELLED",
          at: "2026-12-11T00:00:00Z",
        },
      },
    }),
  ];
  const codes = (filter: LessonFilter, text = "") =>
    filterLessons(lessons, { text, filter, time: "ALL" }, now).map(
      (row) => row.code,
    );

  it("lọc theo trạng thái, buổi hủy chỉ ở Tất cả và Lịch bị hủy", () => {
    expect(codes("ALL")).toHaveLength(6);
    expect(codes("PUBLISHED")).toEqual(["B001", "B002"]);
    expect(codes("CHANGED")).toEqual(["B002"]);
    expect(codes("SCHEDULED")).toEqual(["B002"]);
    expect(codes("HIDDEN")).toEqual(["B003"]);
    expect(codes("NO_PLAN")).toEqual(["B004"]);
    expect(codes("UNPUBLISHED")).toEqual(["B004", "B005"]);
    expect(codes("ISSUE")).toEqual(["B006"]);
  });

  it("tìm không phân biệt dấu, theo tên bài hoặc mã buổi", () => {
    expect(codes("ALL", "hoi duong")).toEqual(["B001"]);
    expect(codes("ALL", " b00")).toHaveLength(6);
    expect(codes("HIDDEN", "hoi duong")).toEqual([]);
  });

  it("chia buổi đã qua và sắp tới theo giờ kết thúc", () => {
    const at = (time: "UPCOMING" | "PAST") =>
      filterLessons(lessons, { text: "", filter: "ALL", time }, now).length;
    expect([at("PAST"), at("UPCOMING")]).toEqual([1, 5]);
  });

  it("bốn con số đầu trang không tính buổi đã hủy", () => {
    expect(programCounts(lessons)).toEqual({
      total: 5,
      written: 4,
      open: 2,
      scheduled: 1,
      closed: 2,
    });
    expect(lessonState(lessons[5]!)).toBe("LESSON_CANCELLED");
  });
});
