import { describe, expect, it } from "vitest";
import {
  assignmentDraftSchema,
  assignmentFileProblem,
  assignmentReviseSchema,
  assignmentStage,
  contentIssues,
  publishIssues,
} from "@qllh/domain";

const now = new Date("2026-12-12T03:00:00Z");
const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
const limits = {
  maxFiles: 2,
  maxFileBytes: 100,
  maxTotalBytes: 150,
  maxScore: 100,
};
const ready = {
  title: "Bài 1",
  body: "Viết",
  links: [],
  files: [],
  grade: { mode: "NUMERIC" as const, maxScore: 10 },
  classStatus: "ACTIVE",
  scope: "CLASS" as const,
  activeStudents: 0,
  allowedForms: ["TEXT"],
  dueAt: null,
};

describe("điều kiện công bố bài tập", () => {
  it("lớp chưa có học viên vẫn công bố được; bài riêng thì cần người nhận", () => {
    expect(publishIssues(ready, limits, now)).toEqual([]);
    expect(
      publishIssues({ ...ready, scope: "INDIVIDUAL" }, limits, now),
    ).toEqual(["NO_STUDENTS"]);
  });

  it("hạn và giờ hẹn phải ở tương lai, hạn sau giờ hẹn", () => {
    const check = (dueAt: Date | null, publishAt: Date | null) =>
      publishIssues({ ...ready, dueAt, publishAt }, limits, now);
    expect(check(now, null)).toEqual(["DUE_IN_PAST"]);
    expect(check(at(1), now)).toEqual(["SCHEDULE_IN_PAST"]);
    expect(check(at(1), at(1))).toEqual(["DUE_BEFORE_SCHEDULE"]);
    expect(check(at(2), at(1))).toEqual([]);
  });

  it("chỉ cần tệp hoặc liên kết là đủ nội dung; tệp chưa xong thì chặn", () => {
    const content = (state: "READY" | "PROCESSING" | "ERROR" | "TRASHED") =>
      contentIssues(
        { ...ready, body: "  ", files: [{ state, bytes: 10 }] },
        limits,
      );
    expect(content("READY")).toEqual([]);
    expect(content("PROCESSING")).toEqual(["FILE_PROCESSING"]);
    expect(content("ERROR")).toEqual(["FILE_ERROR"]);
    expect(content("TRASHED")).toEqual(["FILE_ERROR"]);
    expect(contentIssues({ ...ready, body: " " }, limits)).toEqual([
      "CONTENT_REQUIRED",
    ]);
  });

  it("thang điểm vượt mức Admin cho phép", () => {
    expect(
      contentIssues(
        { ...ready, grade: { mode: "NUMERIC", maxScore: 101 } },
        limits,
      ),
    ).toEqual(["GRADE_SCALE_INVALID"]);
  });

  it("giới hạn tệp: số lượng, từng tệp, tổng; liên kết không tính dung lượng", () => {
    const of = (...bytes: Array<number | null>) =>
      assignmentFileProblem(
        bytes.map((value) => ({ bytes: value })),
        limits,
      )?.kind ?? null;
    expect(of(100, 50)).toBeNull();
    expect(of(1, 1, 1)).toBe("FILES");
    expect(of(101)).toBe("FILE_BYTES");
    expect(of(100, 51)).toBe("TOTAL_BYTES");
    expect(of(null, 100)).toBeNull();
  });
});

describe("lệnh và giai đoạn", () => {
  it("đã hẹn là bài nháp có giờ công bố", () => {
    const of = (status: string, scheduledPublishAt: Date | null = null) =>
      assignmentStage({ status, scheduledPublishAt });
    expect(of("DRAFT")).toBe("DRAFT");
    expect(of("DRAFT", at(1))).toBe("SCHEDULED");
    expect(of("PUBLISHED")).toBe("OPEN");
    expect(of("WITHDRAWN")).toBe("WITHDRAWN");
  });

  it("đổi yêu cầu phải nêu thay đổi; sửa nhỏ không đổi hạn", () => {
    const ok = (input: Record<string, unknown>) =>
      assignmentReviseSchema.safeParse({ expectedVersion: 1, ...input })
        .success;
    expect(ok({ changeKind: "MINOR" })).toBe(true);
    expect(ok({ changeKind: "MAJOR" })).toBe(false);
    expect(ok({ changeKind: "MAJOR", changeNote: "Thêm câu 3" })).toBe(true);
    expect(
      ok({ changeKind: "MINOR", due: { mode: "CLASS", dueAt: null } }),
    ).toBe(false);
  });

  it("tiêu đề gộp một dòng; điểm số bắt buộc có thang", () => {
    const base = {
      expectedVersion: 0,
      title: "Bài\n 1",
      body: "",
      links: [],
      attachments: [],
      gradeMode: "NUMERIC",
      maxScore: 10,
      kind: "WRITING",
      scope: "CLASS",
      membershipIds: [],
      lessonId: null,
      allowedForms: [],
      dueAt: null,
      allowLate: false,
      notifyOnPublish: true,
    };
    expect(assignmentDraftSchema.parse(base).title).toBe("Bài 1");
    expect(
      assignmentDraftSchema.safeParse({ ...base, maxScore: null }).success,
    ).toBe(false);
    expect(
      assignmentDraftSchema.safeParse({
        ...base,
        links: [{ url: "http://khong-https.vn", label: "" }],
      }).success,
    ).toBe(false);
  });
});
