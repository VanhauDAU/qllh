import { describe, expect, it } from "vitest";
import {
  LESSON_PLAN_LIMITS,
  classSyllabusSaveSchema,
  emptyLessonPlan,
  lessonPlanIsEmpty,
  lessonPlanMinutes,
  lessonPlanSaveSchema,
  lessonPlanStepSchema,
  lessonPlanStepsSchema,
  lessonPlanTemplateCreateSchema,
  lessonPlanTemplateUpdateSchema,
} from "@qllh/domain";
import { messages } from "@qllh/i18n";
import {
  memberProgramHref,
  programHref,
} from "../../frontend/src/features/m04/program/links";
import { lessonPlanPrintHtml } from "../../frontend/src/features/m04/program/print-plan";
import {
  AUTOSAVE_IDLE_MS,
  AUTOSAVE_MAX_WAIT_MS,
  autosaveDelay,
  focusLeftContainer,
} from "../../frontend/src/features/m04/shared/autosave-timing";

const step = (over: Record<string, unknown> = {}) => ({
  title: "Khởi động",
  minutes: 10,
  note: "",
  ...over,
});

describe("giáo án — schema tiến trình (ADR 0013, Q06)", () => {
  it("nhận bước hợp lệ, điền mặc định, bỏ khóa lạ", () => {
    expect(lessonPlanStepSchema.parse({ title: "A", extra: 1 })).toEqual({
      title: "A",
      minutes: 0,
      note: "",
    });
    expect(
      lessonPlanStepsSchema.parse(
        Array.from({ length: LESSON_PLAN_LIMITS.stepsMax }, () => step()),
      ),
    ).toHaveLength(20);
  });

  it("chặn quá 20 bước, phút ngoài 0–600 hoặc lẻ, chữ quá dài", () => {
    expect(
      lessonPlanStepsSchema.safeParse(Array.from({ length: 21 }, () => step()))
        .success,
    ).toBe(false);
    for (const bad of [
      step({ minutes: 601 }),
      step({ minutes: -1 }),
      step({ minutes: 1.5 }),
      step({ title: "x".repeat(151) }),
      step({ note: "x".repeat(1001) }),
    ])
      expect(lessonPlanStepSchema.safeParse(bad).success).toBe(false);
  });

  it("lưu giáo án cần expectedVersion; các trường chữ có giới hạn", () => {
    expect(lessonPlanSaveSchema.safeParse({}).success).toBe(false);
    const ok = lessonPlanSaveSchema.parse({ expectedVersion: 0 });
    expect(ok).toMatchObject({ ...emptyLessonPlan(), expectedVersion: 0 });
    expect(
      lessonPlanSaveSchema.safeParse({
        expectedVersion: 0,
        content: "x".repeat(LESSON_PLAN_LIMITS.contentMax + 1),
      }).success,
    ).toBe(false);
    expect(
      classSyllabusSaveSchema.safeParse({
        overview: "x".repeat(10_001),
        expectedVersion: 0,
      }).success,
    ).toBe(false);
  });

  it("mẫu: tạo từ buổi hoặc từ nội dung; sửa không điền mặc định", () => {
    expect(
      lessonPlanTemplateCreateSchema.safeParse({
        name: "Mẫu",
        fromLessonId: "lesson_1",
      }).success,
    ).toBe(true);
    expect(
      lessonPlanTemplateCreateSchema.safeParse({ name: " ", title: "x" })
        .success,
    ).toBe(false);
    // Đổi tên không được xóa nội dung mẫu.
    expect(
      lessonPlanTemplateUpdateSchema.parse({ name: "Mới", expectedVersion: 2 }),
    ).toEqual({ name: "Mới", expectedVersion: 2 });
  });

  it("giáo án trống và tổng phút", () => {
    expect(lessonPlanIsEmpty(emptyLessonPlan())).toBe(true);
    // Chỉ có ghi chú riêng vẫn là giáo án có nội dung (giáo viên thấy).
    expect(
      lessonPlanIsEmpty({ ...emptyLessonPlan(), teacherNote: "nhớ" }),
    ).toBe(false);
    expect(
      lessonPlanMinutes([step(), step({ minutes: 35 }), step({ minutes: 0 })]),
    ).toBe(45);
  });
});

describe("giáo án — nhịp tự lưu", () => {
  it("ngừng gõ 1,5 giây thì lưu; gõ liên tục thì tối đa 10 giây lưu một lần", () => {
    expect(AUTOSAVE_IDLE_MS).toBe(1500);
    expect(AUTOSAVE_MAX_WAIT_MS).toBe(10_000);
    // Vừa bắt đầu gõ: chờ đủ nhịp nghỉ.
    expect(autosaveDelay(0, 0)).toBe(1500);
    expect(autosaveDelay(0, 5_000)).toBe(1500);
    // Gần mốc tối đa: chỉ chờ phần còn lại.
    expect(autosaveDelay(0, 9_000)).toBe(1000);
    // Quá mốc: lưu ngay.
    expect(autosaveDelay(0, 12_000)).toBe(0);
  });

  it("chỉ lưu khi focus rời hẳn khung soạn", () => {
    const inner = {} as Node;
    const box = {
      contains: (node: Node) => node === inner,
    } as unknown as Element;
    const left = (relatedTarget: EventTarget | null) =>
      focusLeftContainer({ currentTarget: box, relatedTarget });
    // Bấm ra ngoài trang / vùng không nhận focus.
    expect(left(null)).toBe(true);
    // Chuyển sang ô khác trong khung: chưa lưu.
    expect(left(inner as unknown as EventTarget)).toBe(false);
    // Sang phần khác của trang: lưu ngay.
    expect(left({} as EventTarget)).toBe(true);
  });
});

describe("giáo án — liên kết, in, bản dịch", () => {
  it("liên kết tab Chương trình", () => {
    expect(programHref("c1")).toBe("/giaovien/lop-hoc/c1?tab=chuong-trinh");
    expect(programHref("c1", "l 2")).toBe(
      "/giaovien/lop-hoc/c1?tab=chuong-trinh&buoi=l+2",
    );
    expect(memberProgramHref("l1")).toBe("?tab=chuong-trinh&buoi=l1");
  });

  it("phiếu in thoát HTML", () => {
    const label = (count: number) => `${count}`;
    const html = lessonPlanPrintHtml({
      plan: { ...emptyLessonPlan(), title: "<script>x</script>" },
      className: "<b>Lớp</b>",
      lessonLabel: "B01",
      dateLabel: "",
      labels: {
        heading: "Giáo án",
        objectives: "",
        steps: "",
        content: "",
        preparation: "",
        studentNotes: "",
        teacherNote: "Ghi chú riêng",
        minutes: label,
        total: label,
      },
      includeTeacherNote: false,
      lang: "vi",
    });
    expect(html).not.toContain("<script>x");
    expect(html).toContain("&lt;script&gt;");
  });

  it("đủ khóa m04Program* ở cả 3 ngôn ngữ", () => {
    const keys = (locale: keyof typeof messages) =>
      Object.keys(messages[locale])
        .filter((key) => key.startsWith("m04Program"))
        .sort();
    expect(keys("vi").length).toBeGreaterThan(10);
    expect(keys("zh-CN")).toEqual(keys("vi"));
    expect(keys("en")).toEqual(keys("vi"));
  });
});
