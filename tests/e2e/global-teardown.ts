import { owner, removeSharedAdmin } from "../support/m01-fixtures";

/** Sau toàn bộ E2E: xóa Admin tạm dùng chung (nếu database CI phải tạo). */
export default async function globalTeardown() {
  await removeSharedAdmin();
  await owner.$disconnect();
}
