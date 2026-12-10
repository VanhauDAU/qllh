// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  brandSubject,
  EMAIL_BRAND,
  renderEmailHtml,
} from "../../backend/services/src/email/layout";

const appUrl = "https://app.example.com";

describe("Khung HTML email", () => {
  it("có logo, tên workspace, tiêu đề song ngữ và nút hành động", () => {
    const html = renderEmailHtml({
      appUrl,
      subject: "QLLH · Kích hoạt tài khoản giáo viên / 激活教师账号",
      text: [
        "Tài khoản đã được tạo. / 账号已创建。",
        "Hạn kích hoạt / 激活截止: 13/12/2026 14:30 (GMT+7)",
        "https://app.example.com/giaovien/activate?token=abc",
      ].join("\n\n"),
      workspaceName: "Trung tâm Minh An",
      recipientName: "Nguyễn Văn A",
      actionLabel: "Kích hoạt tài khoản / 激活账号",
    });
    expect(html).toContain(`${appUrl}/brand/logo-compact.png`);
    expect(html).toContain("Trung tâm Minh An");
    expect(html).toContain("Kích hoạt tài khoản giáo viên</h1>");
    expect(html).toContain("激活教师账号");
    expect(html).toContain("Nguyễn Văn A");
    expect(html).toContain("Kích hoạt tài khoản · 激活账号");
    expect(html).toContain(
      'href="https://app.example.com/giaovien/activate?token=abc"',
    );
    expect(html).toContain("13/12/2026 14:30 (GMT+7)");
  });

  it("dùng nhãn trước URL làm chữ trên nút", () => {
    const html = renderEmailHtml({
      appUrl,
      subject: "QLLH · Lịch học mới / 新课表 · Lớp A",
      text: "Xem lịch / 查看课表: https://app.example.com/hocvien/lich-hoc",
    });
    expect(html).toContain("Xem lịch · 查看课表");
    expect(html).toContain("Lớp A");
  });

  it("thoát ký tự HTML trong nội dung do người dùng nhập", () => {
    const html = renderEmailHtml({
      appUrl,
      subject: "QLLH · Lời mời / 邀请 · <b>Lớp</b>",
      text: 'Lời nhắn: <script>alert("x")</script>',
      workspaceName: "<img src=x>",
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("chỉ nhắc bỏ qua email khi là thư bảo mật", () => {
    const base = { appUrl, subject: "QLLH · A", text: "B" };
    expect(renderEmailHtml(base)).not.toContain("如非本人操作");
    expect(renderEmailHtml({ ...base, securityNote: true })).toContain(
      "如非本人操作",
    );
  });

  it("đổi tiền tố tiêu đề sang tên sản phẩm", () => {
    expect(brandSubject("QLLH · Xác minh email / 验证邮箱")).toBe(
      `${EMAIL_BRAND} · Xác minh email / 验证邮箱`,
    );
  });
});
