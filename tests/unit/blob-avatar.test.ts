import { describe, expect, it } from "vitest";
import {
  BLOB_COLORS,
  blobLook,
} from "../../frontend/src/components/blob-avatar";

describe("blobLook", () => {
  it("cùng một tên luôn cho cùng màu và nhịp, không phân biệt hoa/thường, khoảng trắng", () => {
    expect(blobLook("Nguyễn Văn An")).toEqual(blobLook("  nguyễn văn an "));
  });

  it("màu nằm trong bảng màu và danh sách tên khác nhau cho nhiều màu khác nhau", () => {
    const names = [
      "Nguyễn Văn An",
      "Trần Thị Bình",
      "Lê Hoàng Cường",
      "Phạm Minh Dũng",
      "王小明",
      "李华",
      "Đỗ Thu Hà",
      "Võ Quốc Khánh",
    ];
    const colors = names.map((name) => blobLook(name).color);
    for (const color of colors) expect(BLOB_COLORS).toContain(color);
    expect(new Set(colors).size).toBeGreaterThanOrEqual(5);
  });

  it("độ lệch nhịp luôn âm hoặc bằng 0 để nhân vật đang chuyển động ngay khi hiện", () => {
    for (const name of ["a", "b", "c", "Học viên"])
      expect(blobLook(name).delay).toBeLessThanOrEqual(0);
  });
});
