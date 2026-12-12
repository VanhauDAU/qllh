// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import { FinalForm } from "../../frontend/src/features/m05/grading/final-dialog";
import type { Final } from "../../frontend/src/features/m05/grading/resources";

/* Audit 06, M05R-05: trả tổng kết không mất phần đã nhập, không trả hai lần. */
type Call = { method: string; url: string; key: string | null; body: unknown };
const url = "/api/m05/memberships/m1/final-evaluation";
const calls: Call[] = [];
const close = vi.fn();
/** Phản hồi lần lượt; `null` = mất kết nối giữa chừng. */
let replies: Array<{ status?: number; json: unknown } | null> = [];

const row = (patch: Partial<Final> = {}): Final => ({
  id: "f1",
  version: 1,
  number: 1,
  state: "DRAFT",
  score: "8",
  maxScore: "10",
  passed: null,
  comment: "Tốt.",
  changeReason: null,
  returnedAt: null,
  ...patch,
});
const ok = (data: unknown) => ({ json: { data } });
const failed = (code: string, status = 409) => ({
  status,
  json: { error: { code } },
});

beforeEach(() => {
  calls.length = 0;
  close.mockClear();
  vi.stubGlobal("fetch", async (to: string, init: RequestInit = {}) => {
    calls.push({
      method: init.method ?? "GET",
      url: to,
      key:
        (init.headers as Record<string, string>)?.["idempotency-key"] ?? null,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const reply = replies.shift();
    if (!reply) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(reply.json), {
      status: reply.status ?? 200,
    });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = (current?: Final) =>
  render(
    <NextIntlClientProvider locale="vi" messages={messages.vi}>
      <FinalForm row={current} url={url} close={close} />
    </NextIntlClientProvider>,
  );
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const type = (text: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "Nhận xét" }), {
    target: { value: text },
  });
const comment = () =>
  (screen.getByRole("textbox", { name: "Nhận xét" }) as HTMLTextAreaElement)
    .value;
const RETURN = "Trả đánh giá tổng kết";

describe("FinalForm", () => {
  it("TC-G20: mất phản hồi khi trả thì chỉ gửi lại đúng lệnh cũ", async () => {
    replies = [ok({ id: "f1", version: 1 }), null, ok({ id: "f1" })];
    open();
    type("Rất tốt.");
    await press(RETURN);
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(
      "chưa xác nhận đã trả",
    );
    expect(comment()).toBe("Rất tốt.");
    // Chưa biết kết quả: không sửa hay lưu thêm được.
    expect(screen.queryByRole("button", { name: RETURN })).toBeNull();
    await press("Kiểm tra lại");
    expect(calls.map((call) => call.method)).toEqual(["PUT", "POST", "POST"]);
    expect(calls[2]).toEqual(calls[1]);
    expect(calls[1]!.key).toBeTruthy();
    expect(close).toHaveBeenCalledOnce();
  });

  it("TC-G19: đã lưu nháp mà trả lỗi thì giữ các ô, lần sau sửa đúng bản nháp đó", async () => {
    replies = [
      ok({ id: "f1", version: 1 }),
      failed("CLASS_STATE_INVALID"),
      ok({ id: "f1", version: 2 }),
      ok({ id: "f1" }),
    ];
    open();
    type("Tốt.");
    await press(RETURN);
    expect(screen.getByRole("alert").textContent).toContain(
      "Đã lưu nháp nhưng chưa trả được",
    );
    expect(comment()).toBe("Tốt.");
    await press(RETURN);
    expect(calls[2]!.body).toMatchObject({ id: "f1", expectedVersion: 1 });
    expect(close).toHaveBeenCalledOnce();
  });

  it("mất phản hồi khi lưu nháp: đọc lại thấy đã vào thì đi tiếp", async () => {
    replies = [
      null,
      ok([row({ score: null, maxScore: null })]),
      ok({ id: "f1" }),
    ];
    open();
    type("Tốt.");
    await press(RETURN);
    expect(calls.map((call) => call.method)).toEqual(["PUT", "GET", "POST"]);
    expect(calls[2]!.body).toMatchObject({ id: "f1", expectedVersion: 1 });
    expect(close).toHaveBeenCalledOnce();
  });

  it("TC-G21: nơi khác vừa sửa thì hỏi chọn bản, không tự ghi đè", async () => {
    replies = [
      failed("GRADE_DRAFT_STALE"),
      ok([row({ version: 2, comment: "Của máy kia" })]),
      ok({ id: "f1", version: 3 }),
    ];
    open(row());
    type("Của tôi");
    await press("Lưu nháp tổng kết");
    expect(close).not.toHaveBeenCalled();
    expect(comment()).toBe("Của tôi");
    expect(
      (screen.getByRole("button", { name: RETURN }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await press("Giữ bản của tôi");
    expect(calls).toHaveLength(2);
    await press("Lưu nháp tổng kết");
    expect(calls[2]!.body).toMatchObject({
      expectedVersion: 2,
      comment: "Của tôi",
    });
  });
});
