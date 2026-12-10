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

  it("replaces the page that was left when asked (create page after saving)", () => {
    let stack = recordNavigation([], "/giaovien/lop-hoc", "/giaovien/lop-hoc");
    stack[0]!.label = "Lớp học";
    stack = recordNavigation(
      stack,
      "/giaovien/lop-hoc/moi",
      "/giaovien/lop-hoc/moi",
    );
    stack[1]!.label = "Lớp mới";
    stack = recordNavigation(
      stack,
      "/giaovien/lop-hoc/l1",
      "/giaovien/lop-hoc/l1?tab=lich-hoc",
      true,
    );
    // Trang trước của lớp vừa tạo là danh sách lớp, không phải form tạo lớp.
    expect(stack).toEqual([
      { path: "/giaovien/lop-hoc", url: "/giaovien/lop-hoc", label: "Lớp học" },
      {
        path: "/giaovien/lop-hoc/l1",
        url: "/giaovien/lop-hoc/l1?tab=lich-hoc",
      },
    ]);
    // Đổi tab sau đó vẫn chỉ cập nhật trang hiện tại.
    stack = recordNavigation(
      stack,
      "/giaovien/lop-hoc/l1",
      "/giaovien/lop-hoc/l1?tab=cai-dat",
      true,
    );
    expect(stack.map((entry) => entry.url)).toEqual([
      "/giaovien/lop-hoc",
      "/giaovien/lop-hoc/l1?tab=cai-dat",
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
