// @vitest-environment jsdom
import { useState } from "react";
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
import {
  NO_ANSWER,
  ReviewPanel,
  type ReviewAnswer,
} from "../../frontend/src/features/m05/grading/review-panel";
import type { Attempt } from "../../frontend/src/features/m05/grading/resources";

/* Audit 06, M05R-04: chọn tường minh đề nghị nào, giữ hay sửa. */
const calls: { url: string; key: string | null; body: unknown }[] = [];
let replies: (object | null)[] = [];
let answer: ReviewAnswer;
const openCorrection = vi.fn(async () => true),
  refresh = vi.fn(async () => undefined);

const grade = (
  number: number,
  disputes: { id: string; body: string }[],
  score = "6",
) =>
  ({
    id: `g${number}`,
    number,
    version: 1,
    state: "RETURNED",
    score,
    passed: null,
    disputes,
  }) as unknown as Attempt["grades"][number];
const attempt = (...grades: Attempt["grades"]) =>
  ({
    id: "a1",
    number: 1,
    mode: "NUMERIC",
    maxScore: "10",
    canWrite: true,
    grades,
  }) as unknown as Attempt;
const one = { id: "d1", body: "Xem lại câu 2." };
const two = { id: "d2", body: "Xem lại câu 4." };

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({
      url,
      key: (init.headers as Record<string, string>)["idempotency-key"] ?? null,
      body: JSON.parse(String(init.body)),
    });
    const body = replies.shift();
    if (!body) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(body), {
      status: "error" in body ? 409 : 200,
    });
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function Host({ data }: { data: Attempt }) {
  const [value, setValue] = useState(NO_ANSWER);
  answer = value;
  return (
    <NextIntlClientProvider locale="vi" messages={messages.vi}>
      <ReviewPanel
        data={data}
        answer={value}
        setAnswer={setValue}
        openCorrection={openCorrection}
        refresh={refresh}
        busy={false}
      />
    </NextIntlClientProvider>
  );
}
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const reply = (value: string) =>
  fireEvent.change(
    screen.getByRole("textbox", { name: "Phản hồi cho học viên" }),
    { target: { value } },
  );
const SEND = "Gửi trả lời, giữ kết quả";

describe("ReviewPanel", () => {
  it("TC-G15: hai đề nghị thì phải chọn, đổi đề nghị không mang câu trả lời theo", async () => {
    render(<Host data={attempt(grade(2, [two], "7"), grade(1, [one]))} />);
    expect(screen.queryByRole("button", { name: "Giữ kết quả" })).toBeNull();
    await press(/Xem lại câu 2/);
    screen.getByText(/Kết quả hiện tại/);
    await press("Giữ kết quả");
    reply("Câu 2 đã đủ điểm.");
    await press(/Xem lại câu 4/);
    expect(answer).toEqual({ disputeId: "d2", choice: null, reply: "" });
    expect(calls).toEqual([]);
  });

  it("TC-G17: giữ kết quả, mất phản hồi rồi gửi lại cùng khóa", async () => {
    render(<Host data={attempt(grade(1, [one]))} />);
    await press("Giữ kết quả");
    reply("Câu 2 đã đủ điểm.");
    replies = [null, { data: { id: "d1" } }];
    await press(SEND);
    expect(answer.reply).toBe("Câu 2 đã đủ điểm.");
    await press(SEND);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(calls[1]);
    expect(calls[0]).toMatchObject({
      url: "/api/m05/disputes/d1/keep",
      body: { response: "Câu 2 đã đủ điểm.", currentGradeId: "g1" },
    });
    expect(answer).toEqual(NO_ANSWER);
  });

  it("TC-G16: đề nghị bị rút khi đang soạn thì không nhảy sang đề nghị khác", async () => {
    const view = render(<Host data={attempt(grade(1, [one]))} />);
    await press("Sửa theo đề nghị");
    expect(openCorrection).toHaveBeenCalledTimes(1);
    reply("Đã cộng điểm.");
    view.rerender(<Host data={attempt(grade(2, [two]), grade(1, []))} />);
    expect(screen.getByRole("alert").textContent).toContain(
      "Đề nghị này đã được rút hoặc đã có trả lời",
    );
    expect(answer).toMatchObject({ disputeId: "d1", choice: "correct" });
    screen.getByText("Đã cộng điểm.");
    await press("Bỏ câu trả lời này");
    expect(answer).toEqual(NO_ANSWER);
  });

  it("không mở được bản sửa thì chưa coi là đang trả lời", async () => {
    openCorrection.mockResolvedValueOnce(false);
    render(<Host data={attempt(grade(1, [one]))} />);
    await press("Sửa theo đề nghị");
    expect(answer.choice).toBeNull();
  });
});
