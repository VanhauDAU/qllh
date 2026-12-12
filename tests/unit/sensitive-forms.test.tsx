import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { useSubmitGuard } from "../../frontend/src/lib/use-submit-guard";

/**
 * Bấm gửi trước khi React hydrate xong thì trình duyệt tự gửi biểu mẫu; thiếu
 * `method` là GET, đưa mật khẩu hoặc thông tin cá nhân lên URL, lịch sử và nhật
 * ký máy chủ. Vì vậy mọi `<form>` nhạy cảm phải có `method="post"` và nút gửi dùng `useSubmitGuard`.
 */
const srcDir = join(process.cwd(), "frontend/src");

/** Trong biểu mẫu có ô bí mật: mật khẩu, mã TOTP, token hoặc mã truy cập. */
const SECRET_FIELD =
  /<PasswordInput\b|type="password"|one-time-code|name="(?:\w*password|token|code|otp|totp|secret)"/i;

/**
 * Thông tin cá nhân: email, số điện thoại, ngày sinh, trường đơn đăng ký, hồ sơ,
 * ghi chú về học viên và nội dung xin hỗ trợ.
 */
const PERSONAL_FIELD =
  /<ApplicationFields\b|\btype(?:=|: )"(?:email|tel)"|name="(?:birthDate|privateNote|experience|content)"/;

type Form = { name: string; method?: string; text: string; submits: string[] };

function attribute(node: ts.JsxOpeningLikeElement, name: string) {
  for (const item of node.attributes.properties)
    if (
      ts.isJsxAttribute(item) &&
      item.name.getText() === name &&
      item.initializer &&
      ts.isStringLiteral(item.initializer)
    )
      return item.initializer.text;
}

function formsIn(file: string, source: string): Form[] {
  const tree = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const forms: Form[] = [];
  const visit = (node: ts.Node, form?: Form) => {
    let current = form;
    if (ts.isJsxElement(node)) {
      const opening = node.openingElement;
      const tag = opening.tagName.getText();
      if (tag === "form") {
        const line = tree.getLineAndCharacterOfPosition(node.getStart()).line;
        current = {
          name: `${file}:${line + 1}`,
          method: attribute(opening, "method"),
          text: node.getText(),
          submits: [],
        };
        forms.push(current);
      } else if (
        current &&
        // `<button>` thuần không ghi type thì mặc định là nút gửi.
        (attribute(opening, "type") === "submit" ||
          (tag === "button" && !attribute(opening, "type")))
      )
        current.submits.push(opening.getText());
    }
    ts.forEachChild(node, (child) => visit(child, current));
  };
  visit(tree);
  return forms;
}

const forms = readdirSync(srcDir, { recursive: true, encoding: "utf8" })
  .filter((path) => path.endsWith(".tsx"))
  .map((path) => path.split("\\").join("/"))
  .flatMap((file) =>
    formsIn(file, readFileSync(join(srcDir, file), "utf8")).filter(
      (form) => SECRET_FIELD.test(form.text) || PERSONAL_FIELD.test(form.text),
    ),
  );

describe("sensitive forms", () => {
  it("finds every known sensitive form", () => {
    const count: Record<string, number> = {};
    for (const { name } of forms) {
      const file = name.replace(/:\d+$/, "");
      count[file] = (count[file] ?? 0) + 1;
    }
    expect(count).toMatchObject({
      "components/activation-form.tsx": 1,
      "components/auth-recovery-forms.tsx": 2,
      "components/totp-panel.tsx": 2,
      "features/m02/accounts/first-login-form.tsx": 1,
      "features/m02/admissions/public/access-request-form.tsx": 1,
      "features/m02/admissions/public/application-form.tsx": 1,
      "features/m02/admissions/public/invitation-link.tsx": 2,
      "features/m02/admissions/public/my-application.tsx": 1,
      "features/m02/admissions/teacher/application-detail.tsx": 1,
      "features/portals/account/profile-form.tsx": 1,
      "features/portals/account/security-forms.tsx": 2,
      "features/portals/admin/account-lookup.tsx": 1,
      "features/portals/shared/draft-screen.tsx": 1,
      "features/portals/shared/login-form.tsx": 1,
      "features/portals/shared/support-screen.tsx": 1,
      "features/portals/shared/teacher-request-form.tsx": 1,
      "features/portals/teacher/workspace-forms.tsx": 1,
    });
  });

  it.each(forms)("$name never submits natively with GET", (form) => {
    expect(form.method, 'thiếu method="post"').toBe("post");
    expect(form.submits.length, "không thấy nút gửi").toBeGreaterThan(0);
    for (const submit of form.submits)
      expect(submit, "nút gửi thiếu useSubmitGuard").toContain(
        "{...submitGuard}",
      );
  });
});

describe("useSubmitGuard", () => {
  function Submit({ blocked }: { blocked?: boolean }) {
    return <button {...useSubmitGuard(blocked)}>Gửi</button>;
  }

  it("locks the server-rendered button, then unlocks it after hydration", async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Submit />);
    const button = container.querySelector("button")!;
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute("data-hydrating")).toBe(true);

    const onRecoverableError = vi.fn();
    const root = await act(async () =>
      hydrateRoot(container, <Submit />, { onRecoverableError }),
    );
    expect(container.querySelector("button")).toBe(button);
    expect(button.disabled).toBe(false);
    expect(button.hasAttribute("data-hydrating")).toBe(false);
    expect(onRecoverableError).not.toHaveBeenCalled();

    // Đang gửi: vẫn khóa nhưng hiện mờ như mọi nút bị khóa khác.
    await act(async () => root.render(<Submit blocked />));
    expect(button.disabled).toBe(true);
    expect(button.hasAttribute("data-hydrating")).toBe(false);
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
});
