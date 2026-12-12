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
import { BulkReturnDialog } from "../../frontend/src/features/m05/grading/bulk-return-dialog";
import type { BulkItem } from "../../frontend/src/features/m05/grading/bulk-return";
import type { Queue } from "../../frontend/src/features/m05/grading/resources";

/* Audit 06, M05R-03: lô chốt lúc mở hộp, biên nhận từng học viên, không trả trùng. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));
type Sent = { key: string | null; ids: string[] };
const sent: Sent[] = [];
/** Trả lời cho từng lô; `null` = mất kết nối. */
let reply: (ids: string[], call: number) => unknown;
const close = vi.fn(),
  refresh = vi.fn(async () => undefined);

const item = (n: number, patch: Partial<BulkItem> = {}): BulkItem => ({
  id: `g${n}`,
  attemptId: `a${n}`,
  version: 1,
  name: `Học viên ${n}`,
  mode: "NUMERIC",
  score: "8",
  maxScore: "10",
  passed: null,
  reason: null,
  ...patch,
});
const group = (drafts: BulkItem[]): Queue[number] => ({
  id: "b1",
  title: "Đọc hiểu",
  classId: "c1",
  className: "Lớp A2",
  stats: {} as Queue[number]["stats"],
  disputes: [],
  ungraded: [],
  drafts,
});
const ok = (ids: string[]) => ({
  data: ids.map((id) => ({ id, ok: true, reason: null })),
});

beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const ids = (
      JSON.parse(String(init.body)) as { items: { gradeId: string }[] }
    ).items.map((i) => i.gradeId);
    sent.push({
      ids,
      key: (init.headers as Record<string, string>)["idempotency-key"] ?? null,
    });
    const body = reply(ids, sent.length);
    if (!body) throw new TypeError("Failed to fetch");
    const failed = (body as { error?: unknown }).error;
    return new Response(JSON.stringify(body), { status: failed ? 423 : 200 });
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
const ui = (chosen: Queue[number], live = chosen) => (
  <NextIntlClientProvider locale="vi" messages={messages.vi}>
    <BulkReturnDialog
      group={chosen}
      live={live}
      refresh={refresh}
      onClose={close}
    />
  </NextIntlClientProvider>
);
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

describe("BulkReturnDialog", () => {
  it("TC-G09: bài chấm xong sau khi mở hộp không tự vào lô", async () => {
    reply = ok;
    const chosen = group([
      item(1),
      item(2, { score: null, reason: "GRADE_INCOMPLETE" }),
    ]);
    const view = render(ui(chosen));
    screen.getByText("Học viên 1");
    screen.getByText("8/10");
    screen.getByText("Không trả 1 bài");
    view.rerender(ui(chosen, group([item(1), item(3)])));
    screen.getByText("1 bài vừa chấm xong không nằm trong lần trả này.");
    expect(screen.queryByText("Học viên 3")).toBeNull();
    await press("Trả 1 bài");
    expect(sent.map((s) => s.ids)).toEqual([["g1"]]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("TC-G10: nêu đúng học viên chưa trả được, kể cả khi bài đã rời hàng chờ", async () => {
    reply = () => ({
      data: [
        { id: "g1", ok: true, reason: null },
        { id: "g2", ok: false, reason: "GRADE_DRAFT_STALE" },
      ],
    });
    const chosen = group([item(1), item(2)]);
    const view = render(ui(chosen));
    await press("Trả 2 bài");
    view.rerender(ui(chosen, undefined));
    expect(screen.getByRole("status").textContent).toBe("Đã trả 1 bài.");
    screen.getByText("Học viên 2");
    expect(screen.queryByText("Học viên 1")).toBeNull();
    // Không còn gì để gửi lại: chỉ còn nút đóng.
    expect(screen.queryByRole("button", { name: /Thử lại/ })).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });

  it("TC-G11/G12: mất phản hồi báo chưa rõ, thử lại cùng khóa và chỉ phần còn thiếu", async () => {
    reply = (ids, call) =>
      call === 1
        ? {
            data: [
              { id: "g1", ok: true, reason: null },
              { id: "g2", ok: false, reason: "RETURN_UNCONFIRMED" },
              { id: "g3", ok: true, reason: null },
            ],
          }
        : call === 2
          ? null
          : ok(ids);
    render(ui(group([item(1), item(2), item(3)])));
    await press("Trả 3 bài");
    screen.getByText("Chưa rõ đã trả hay chưa");
    await press("Thử lại 1 bài");
    screen.getByText("Chưa rõ đã trả hay chưa");
    await press("Thử lại 1 bài");
    expect(sent.map((s) => s.ids)).toEqual([
      ["g1", "g2", "g3"],
      ["g2"],
      ["g2"],
    ]);
    expect(new Set(sent.map((s) => s.key)).size).toBe(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("TC-G13: lô lớn được chia nhỏ; hỏng giữa chừng thì phần sau chưa gửi", async () => {
    reply = (ids, call) => (call === 2 ? null : ok(ids));
    render(ui(group(Array.from({ length: 60 }, (_, i) => item(i + 1)))));
    await press("Trả 60 bài");
    expect(sent.map((s) => s.ids.length)).toEqual([25, 25]);
    expect(screen.getByRole("status").textContent).toContain("Đã trả 25 bài.");
    expect(screen.getAllByText("Chưa rõ đã trả hay chưa")).toHaveLength(25);
    expect(screen.getAllByText("Chưa gửi")).toHaveLength(10);
    await press("Thử lại 35 bài");
    expect(sent.map((s) => s.ids.length)).toEqual([25, 25, 25, 10]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("bị từ chối cả lô: nêu lý do, không gọi là chưa rõ", async () => {
    reply = () => ({ error: { code: "WORKSPACE_LOCKED" } });
    render(ui(group([item(1)])));
    await press("Trả 1 bài");
    screen.getByText("Chưa gửi");
    expect(screen.getByRole("alert").textContent).toBe(
      messages.vi.err_WORKSPACE_LOCKED,
    );
    screen.getByRole("button", { name: "Thử lại 1 bài" });
  });
});
