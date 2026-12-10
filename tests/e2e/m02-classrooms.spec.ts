import { randomUUID } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { emailTokenFromOutbox, provisionTeacher } from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
  resetLoopbackSignInLimit,
  takeOutbox,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const password = `Bac-ha-${suffix}-Lake!`;
let token = "";
function png() {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.from([0, 30, 120, 190]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(row)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test.beforeAll(async () => {
  await resetLoopbackSignInLimit();
  const adminId = await fixtureAdmin(suffix);
  await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("classroom-ui"),
      phoneE164: `+8491${String(Date.now()).slice(-7)}`,
      workspaceName: `Lớp UI ${suffix}`,
      workspaceSlug: `e2e-class-${suffix}`,
    },
  );
  const payload = await takeOutbox(
    suffix,
    "identity.teacher.activation.requested",
    ids.email("classroom-ui"),
  );
  token = String(
    emailTokenFromOutbox("identity.teacher.activation.requested", payload) ??
      "",
  );
});
test.afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
});

test("teacher creates a course and class and opens the 11-tab detail", async ({
  page,
}) => {
  await page.goto(`/giaovien/activate?token=${encodeURIComponent(token)}`);
  await page
    .getByRole("textbox", { name: "Số điện thoại" })
    .fill(`+8492${String(Date.now()).slice(-7)}`);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Kích hoạt tài khoản" }).click();
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "đã được kích hoạt" }),
  ).toBeVisible();
  await page.goto("/giaovien");
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(ids.email("classroom-ui"));
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  // Trang Tổng quan chào giáo viên bằng tên; sidebar (chứa tên workspace) bị
  // ẩn trên điện thoại nên không dùng nó để xác nhận đã đăng nhập.
  await expect(
    page.getByRole("heading", { level: 1, name: `Giáo viên ${suffix}` }),
  ).toBeVisible();
  await page.goto("/giaovien/khoa-hoc");
  await page.getByRole("button", { name: "Tạo khóa học" }).click();
  await page
    .getByRole("textbox", { name: "Tên khóa học" })
    .fill(`Khóa E2E ${suffix}`);
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(`Khóa E2E ${suffix}`)).toBeVisible();
  await page.getByRole("button", { name: "Tạo khóa học" }).click();
  await page
    .getByRole("textbox", { name: "Tên khóa học" })
    .fill(`Khóa xóa ${suffix}`);
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await page
    .getByRole("button", { name: `Thêm thao tác cho Khóa xóa ${suffix}` })
    .click();
  await page.getByRole("menuitem", { name: "Xóa khóa học" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Xóa khóa học" })
    .click();
  await expect(page.getByText(`Khóa xóa ${suffix}`)).toHaveCount(0);
  await page.goto("/giaovien/lop-hoc");
  await page.getByRole("link", { name: "Tạo lớp học" }).click();
  await expect(page).toHaveURL(/\/giaovien\/lop-hoc\/moi/);
  const wizard = page.locator("form");
  const next = () => wizard.getByRole("button", { name: "Tiếp tục" }).click();
  // Bước 1: nguồn — mặc định tạo mới.
  await expect(wizard.getByRole("radio", { name: /Tạo mới/ })).toBeChecked();
  await next();
  // Bước 2 bắt lỗi ngay, không cho đi tiếp khi thiếu tên lớp.
  await next();
  await expect(wizard.getByText("Bước 2/6")).toBeVisible();
  await wizard
    .getByRole("textbox", { name: "Tên lớp" })
    .fill(`Lớp E2E ${suffix}`);
  await expect(
    wizard.getByRole("heading", { name: `Lớp E2E ${suffix}` }),
  ).toBeVisible();
  await next();
  // Bước 3: lịch học — thứ, giờ bắt đầu + thời lượng, ngày bắt đầu, số buổi;
  // ngày kết thúc tự tính, không nhập tay.
  await expect(wizard.getByText("Bước 3/6")).toBeVisible();
  await wizard.getByRole("button", { name: "Thứ Hai" }).click();
  await wizard.getByRole("button", { name: "Thứ Tư" }).click();
  await wizard.getByLabel("Thời gian bắt đầu").fill("18:30");
  await wizard.getByRole("textbox", { name: "Thời lượng" }).fill("1h30");
  await wizard.getByLabel(/^Ngày bắt đầu/).fill("2027-03-01");
  await expect(wizard.getByText(/lớp chạy liên tục/i).first()).toBeVisible();
  await wizard.getByRole("textbox", { name: "Tổng số buổi" }).fill("4");
  await expect(wizard.getByText(/10\/03\/2027/).first()).toBeVisible();
  await expect(wizard.getByLabel(/Ngày kết thúc/)).toHaveCount(0);
  await next();
  // Bước 4: học phí theo buổi (đóng sau) và số học viên tối đa.
  await wizard.getByRole("radio", { name: "Theo buổi", exact: true }).click();
  await wizard.getByLabel(/^Học phí mỗi buổi/).fill("200000");
  await expect(
    wizard.getByRole("textbox", { name: "Số học viên tối đa" }),
  ).toHaveValue("20");
  await next();
  await expect(wizard.getByText("Bước 5/6")).toBeVisible();
  await next();
  await expect(wizard.getByText("Bước 6/6")).toBeVisible();
  await expect(
    wizard.getByText("4 buổi", { exact: false }).first(),
  ).toBeVisible();
  await expect(wizard.getByText(/200\.000\s*₫ \/ buổi/).first()).toBeVisible();
  await wizard.getByRole("button", { name: "Tạo và mở lớp" }).click();
  await expect(page).toHaveURL(/\/giaovien\/lop-hoc\/(?!moi)[^/?]+/);
  await expect(
    page.getByRole("navigation", { name: "Lớp học" }).getByRole("link"),
  ).toHaveCount(11);
  await page
    .getByRole("navigation", { name: "Lớp học" })
    .getByRole("link", { name: "Học viên" })
    .click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Xuất CSV học viên" }).click();
  expect((await downloadPromise).suggestedFilename()).toMatch(/students\.csv$/);
  await page
    .getByRole("navigation", { name: "Lớp học" })
    .getByRole("link", { name: "Cài đặt lớp" })
    .click();
  await expect(page).toHaveURL(/tab=cai-dat/);
  // Cài đặt chia mục: chỉ hiện mục đang chọn ở menu bên trái.
  const sections = page.getByRole("navigation", { name: "Các mục cài đặt" });
  await expect(page.getByLabel("Thời gian bắt đầu")).toHaveCount(0);
  await sections.getByRole("link", { name: "Lịch dự kiến" }).click();
  await expect(page).toHaveURL(/muc=lich-hoc/);
  // Lịch dự kiến (kể cả tổng số buổi và thời lượng) được lưu cùng lớp.
  await expect(page.getByLabel("Thời gian bắt đầu")).toHaveValue("18:30");
  await expect(page.getByRole("textbox", { name: "Thời lượng" })).toHaveValue(
    "90",
  );
  await expect(page.getByRole("textbox", { name: "Tổng số buổi" })).toHaveValue(
    "4",
  );
  await expect(page.getByRole("button", { name: "Thứ Hai" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await sections.getByRole("link", { name: "Ảnh lớp" }).click();
  await page
    .getByLabel("Tải ảnh lớp")
    .setInputFiles({ name: "class.png", mimeType: "image/png", buffer: png() });
  await expect(
    page.getByRole("status").filter({ hasText: "Ảnh đang được kiểm tra" }),
  ).toBeVisible();
  // Xem trước ngay ảnh vừa chọn, trước khi kiểm tra xong.
  await expect(
    page.getByRole("img", { name: `Ảnh lớp Lớp E2E ${suffix}` }).first(),
  ).toBeVisible();
  // Cài đặt: một thanh "Lưu thay đổi" chung, chỉ hiện khi có thay đổi.
  const unsaved = page.getByRole("region", {
    name: "Bạn có thay đổi chưa lưu",
  });
  await expect(unsaved).toHaveCount(0);
  await sections.getByRole("link", { name: "Học phí" }).click();
  await page.getByRole("textbox", { name: "Số học viên tối đa" }).fill("25");
  await expect(unsaved).toBeVisible();
  await unsaved.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(unsaved).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Số học viên tối đa" }),
  ).toHaveValue("25");
  // Vòng đời: một hành động chính ở đầu trang, còn lại trong menu "⋯";
  // hộp xác nhận có nút mang tên hành động.
  const more = page.getByRole("button", {
    name: `Thêm thao tác cho Lớp E2E ${suffix}`,
  });
  // "Tạo và mở lớp" đã kích hoạt lớp.
  await expect(page.getByText("Đang hoạt động").first()).toBeVisible();
  await more.click();
  await page.getByRole("menuitem", { name: "Kết thúc lớp" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Kết thúc lớp" })
    .click();
  await expect(page.getByRole("button", { name: "Mở lại lớp" })).toBeVisible();
  await more.click();
  await page.getByRole("menuitem", { name: "Lưu trữ" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Lưu trữ" })
    .click();
  await expect(page.getByRole("button", { name: "Khôi phục" })).toBeVisible();
  // Đã chuyển qua nhiều tab, nút Quay lại vẫn về danh sách lớp.
  await page.getByRole("link", { name: "Quay lại Lớp học" }).click();
  await expect(page).toHaveURL(/\/giaovien\/lop-hoc(\?.*)?$/);
});
