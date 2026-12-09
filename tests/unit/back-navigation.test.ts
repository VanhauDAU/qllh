import { describe, expect, it } from "vitest";
import { recordNavigation } from "../../frontend/src/features/portals/shared/back-navigation";

describe("back navigation history", () => {
  it("pushes new pages, replaces query changes and pops on return", () => {
    let stack = recordNavigation(
      [],
      "/giaovien/khoa-hoc",
      "/giaovien/khoa-hoc",
    );
    stack = recordNavigation(
      stack,
      "/giaovien/khoa-hoc/c1",
      "/giaovien/khoa-hoc/c1",
    );
    stack[1]!.label = "HSK 1";
    stack = recordNavigation(
      stack,
      "/giaovien/lop-hoc/l1",
      "/giaovien/lop-hoc/l1",
    );
    stack = recordNavigation(
      stack,
      "/giaovien/lop-hoc/l1",
      "/giaovien/lop-hoc/l1?tab=cai-dat",
    );
    expect(stack.map((entry) => entry.url)).toEqual([
      "/giaovien/khoa-hoc",
      "/giaovien/khoa-hoc/c1",
      "/giaovien/lop-hoc/l1?tab=cai-dat",
    ]);
    // Trang trước của chi tiết lớp là chi tiết khóa học, giữ nguyên tên.
    expect(stack.at(-2)).toMatchObject({
      path: "/giaovien/khoa-hoc/c1",
      label: "HSK 1",
    });
    stack = recordNavigation(
      stack,
      "/giaovien/khoa-hoc/c1",
      "/giaovien/khoa-hoc/c1",
    );
    expect(stack.map((entry) => entry.path)).toEqual([
      "/giaovien/khoa-hoc",
      "/giaovien/khoa-hoc/c1",
    ]);
  });

  it("keeps at most 30 entries", () => {
    let stack: ReturnType<typeof recordNavigation> = [];
    for (let index = 0; index < 40; index += 1)
      stack = recordNavigation(stack, `/p${index}`, `/p${index}`);
    expect(stack).toHaveLength(30);
    expect(stack[0]!.path).toBe("/p10");
  });
});
