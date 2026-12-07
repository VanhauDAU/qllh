import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Button } from "@qllh/ui";
afterEach(cleanup);
it("does not submit a disabled scaffold action", () => {
  const clicked = vi.fn();
  render(
    <Button disabled onClick={clicked}>
      Đăng nhập / 登录
    </Button>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Đăng nhập / 登录" }));
  expect(clicked).not.toHaveBeenCalled();
});
