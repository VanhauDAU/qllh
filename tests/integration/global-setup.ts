/** Sau toàn bộ test tích hợp: xóa Admin tạm dùng chung (nếu đã tạo). */
export default function setup() {
  return async () => {
    const { owner, removeSharedAdmin } =
      await import("../support/m01-fixtures");
    await removeSharedAdmin();
    await owner.$disconnect();
  };
}
