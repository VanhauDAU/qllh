import { act, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import type { ApiResult } from "../../frontend/src/lib/api-client";

vi.mock("@/lib/api-client", () => ({
  useErrorText: () => (code: string) => code,
}));

const { AUTOSAVE_IDLE_MS } =
  await import("../../frontend/src/lib/autosave/timing");
const { useVersionedAutosave } =
  await import("../../frontend/src/lib/autosave/use-versioned-autosave");
const {
  activateDraftScope,
  clearDraftBackups,
  clearScopedDraftBackups,
  purgeExpiredDraftBackups,
  isTransientSaveError,
  readDraftBackup,
  writeDraftBackup,
} = await import("../../frontend/src/lib/autosave/draft-backup");

const wrapper = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider
    locale="vi"
    messages={messages.vi}
    timeZone="Asia/Ho_Chi_Minh"
  >
    {children}
  </NextIntlClientProvider>
);

const teacher = { userId: "u1", workspaceId: "w1" };

type Sent = { value: string; expectedVersion: number; generation?: string };
type Saved = ApiResult<{ version: number; generation?: string }>;
type Server = { value: string; version: number; generation?: string };
const sent: Sent[] = [];
let respond: (call: Sent) => Saved | Promise<Saved> = (call) => ({
  ok: true,
  data: { version: call.expectedVersion + 1 },
});
let server: Server | null = { value: "server", version: 5 };

function setup(
  props: Partial<{
    initial: string;
    version: number;
    backupKey: string;
    generation: string;
    remote: Server;
  }> = {},
) {
  return renderHook(
    (current: typeof props) =>
      useVersionedAutosave<string>({
        initial: current.initial ?? "",
        version: current.version ?? 0,
        generation: current.generation,
        save: async (value, expectedVersion, generation) => {
          const call = generation
            ? { value, expectedVersion, generation }
            : { value, expectedVersion };
          sent.push(call);
          return respond(call);
        },
        staleCode: "LESSON_PLAN_STALE",
        fetchLatest: async () => server,
        backupKey: current.backupKey ?? "lesson-plan:L1",
        remote: current.remote,
      }),
    { wrapper, initialProps: props },
  );
}

async function idle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS);
  });
}

describe("useVersionedAutosave — bảo vệ bản nháp (giáo án, tổng quan lớp)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sent.length = 0;
    localStorage.clear();
    activateDraftScope(teacher);
    server = { value: "server", version: 5 };
    respond = (call) => ({
      ok: true,
      data: { version: call.expectedVersion + 1 },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves after the idle delay with the expected version and clears the device copy", async () => {
    const { result } = setup();
    act(() => result.current.update("Bài 1"));
    expect(readDraftBackup("lesson-plan:L1")?.value).toBe("Bài 1");
    await idle();
    expect(sent).toEqual([{ value: "Bài 1", expectedVersion: 0 }]);
    expect(result.current.status).toBe("saved");
    expect(result.current.version()).toBe(1);
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
  });

  it("keeps the draft on a version conflict instead of reloading over it", async () => {
    respond = () => ({ ok: false, code: "LESSON_PLAN_STALE" });
    const { result } = setup();
    act(() => result.current.update("Bản của tôi"));
    await idle();
    expect(result.current.status).toBe("conflict");
    expect(result.current.conflict).toBe(true);
    expect(result.current.value).toBe("Bản của tôi");
    // Gõ tiếp khi đang xung đột: giữ trên máy nhưng không tự ghi đè.
    act(() => result.current.update("Bản của tôi 2"));
    await idle();
    expect(sent).toHaveLength(1);
    expect(readDraftBackup("lesson-plan:L1")?.value).toBe("Bản của tôi 2");
  });

  it("flush() reports failure while a conflict is unresolved (no false success)", async () => {
    respond = () => ({ ok: false, code: "LESSON_PLAN_STALE" });
    const { result } = setup();
    act(() => result.current.update("x"));
    let flushed = true;
    await act(async () => {
      flushed = await result.current.flush();
    });
    expect(flushed).toBe(false);
    expect(result.current.status).toBe("conflict");
  });

  it("flush() reports failure after a network error", async () => {
    respond = () => ({ ok: false, code: "NETWORK_ERROR" });
    const { result } = setup();
    act(() => result.current.update("x"));
    let flushed = true;
    await act(async () => {
      flushed = await result.current.flush();
    });
    expect(flushed).toBe(false);
    expect(result.current.status).toBe("error");
    expect(readDraftBackup("lesson-plan:L1")?.value).toBe("x");
  });

  it("resolve('mine') writes the draft on top of the latest server version", async () => {
    respond = () => ({ ok: false, code: "LESSON_PLAN_STALE" });
    const { result } = setup();
    act(() => result.current.update("Bản của tôi"));
    await idle();
    respond = (call) => ({
      ok: true,
      data: { version: call.expectedVersion + 1 },
    });
    await act(async () => {
      await result.current.resolve("mine");
    });
    expect(sent.at(-1)).toEqual({ value: "Bản của tôi", expectedVersion: 5 });
    expect(result.current.status).toBe("saved");
    expect(result.current.version()).toBe(6);
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
  });

  it("resolve('server') drops the draft and shows the saved version", async () => {
    respond = () => ({ ok: false, code: "LESSON_PLAN_STALE" });
    const { result } = setup();
    act(() => result.current.update("Bản của tôi"));
    await idle();
    await act(async () => {
      await result.current.resolve("server");
    });
    expect(result.current.value).toBe("server");
    expect(result.current.version()).toBe(5);
    expect(result.current.conflict).toBe(false);
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("restores a device copy after navigating away offline and saves it when the base version matches", async () => {
    respond = () => ({ ok: false, code: "NETWORK_ERROR" });
    const first = setup({ version: 2, initial: "cũ" });
    act(() => first.result.current.update("đang soạn"));
    await idle();
    first.unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(readDraftBackup("lesson-plan:L1")).toMatchObject({
      value: "đang soạn",
      baseVersion: 2,
    });

    respond = (call) => ({
      ok: true,
      data: { version: call.expectedVersion + 1 },
    });
    const second = setup({ version: 2, initial: "cũ" });
    expect(second.result.current.value).toBe("đang soạn");
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(sent.at(-1)).toEqual({ value: "đang soạn", expectedVersion: 2 });
    expect(second.result.current.status).toBe("saved");
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
  });

  it("restores a device copy as a conflict when the server moved on meanwhile", async () => {
    writeDraftBackup("lesson-plan:L1", "bản trên máy", 2);
    const { result } = setup({ version: 3, initial: "bản máy khác" });
    expect(result.current.value).toBe("bản trên máy");
    expect(result.current.status).toBe("conflict");
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(sent).toHaveLength(0);
  });

  it("drops the device copy on a permanent error (no endless retries)", async () => {
    respond = () => ({ ok: false, code: "LESSON_PLAN_LOCKED" });
    const { result } = setup();
    act(() => result.current.update("x"));
    await idle();
    expect(result.current.status).toBe("error");
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
  });

  it("adopts a newer server version from realtime only when nothing is unsaved", async () => {
    const view = setup({
      initial: "a",
      version: 1,
      remote: { value: "a", version: 1 },
    });
    view.rerender({
      initial: "a",
      version: 1,
      remote: { value: "b", version: 2 },
    });
    expect(view.result.current.value).toBe("b");
    expect(view.result.current.version()).toBe(2);

    act(() => view.result.current.update("đang gõ"));
    view.rerender({
      initial: "a",
      version: 1,
      remote: { value: "c", version: 3 },
    });
    expect(view.result.current.value).toBe("đang gõ");
    expect(view.result.current.version()).toBe(2);
  });

  // ---- Audit 06: AUD5-01, EXT-01 ----

  it("TC-A01: typing on a restored conflict keeps the original base across reloads", async () => {
    writeDraftBackup("lesson-plan:L1", "bản trên máy", 5);
    const open = () => setup({ version: 6, initial: "bản máy khác" });
    for (const text of ["gõ thêm", "gõ thêm nữa"]) {
      const view = open();
      expect(view.result.current.status).toBe("conflict");
      act(() => view.result.current.update(text));
      await idle();
      expect(readDraftBackup("lesson-plan:L1")).toMatchObject({
        value: text,
        baseVersion: 5,
      });
      view.unmount();
    }
    const last = open();
    expect(last.result.current.status).toBe("conflict");
    expect(last.result.current.value).toBe("gõ thêm nữa");
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(sent).toHaveLength(0);
  });

  it("TC-A02: keeping mine asks again when the server moved past the version seen", async () => {
    server = { value: "bản 6", version: 6 };
    respond = (call) =>
      call.expectedVersion === server!.version
        ? { ok: true, data: { version: call.expectedVersion + 1 } }
        : { ok: false, code: "LESSON_PLAN_STALE" };
    const { result } = setup({ version: 5 });
    act(() => result.current.update("Bản của tôi"));
    await idle();
    expect(result.current.conflict).toBe(true);
    server = { value: "bản 7", version: 7 };
    await act(async () => {
      await result.current.resolve("mine");
    });
    expect(sent.at(-1)?.expectedVersion).toBe(6);
    expect(result.current.conflict).toBe(true);
    expect(result.current.value).toBe("Bản của tôi");
    await act(async () => {
      await result.current.resolve("mine");
    });
    expect(sent.at(-1)?.expectedVersion).toBe(7);
    expect(result.current.status).toBe("saved");
  });

  it("TC-A04: flush() during a save also writes what was typed meanwhile", async () => {
    const waiting: Array<() => void> = [];
    respond = (call) =>
      new Promise((resolve) =>
        waiting.push(() =>
          resolve({ ok: true, data: { version: call.expectedVersion + 1 } }),
        ),
      );
    const { result } = setup();
    act(() => result.current.update("a"));
    await idle();
    let flushed: boolean | undefined;
    act(() => {
      void result.current.flush().then((done) => (flushed = done));
    });
    act(() => result.current.update("ab"));
    for (let turn = 0; turn < 2; turn += 1)
      await act(async () => {
        waiting.shift()?.();
        await vi.advanceTimersByTimeAsync(0);
      });
    expect(sent).toEqual([
      { value: "a", expectedVersion: 0 },
      { value: "ab", expectedVersion: 1 },
    ]);
    expect(flushed).toBe(true);
  });

  it("TC-A05: a fixable validation error keeps the device copy and does not resend it by itself", async () => {
    respond = () => ({ ok: false, code: "VALIDATION_ERROR" });
    const first = setup();
    act(() => first.result.current.update("quá dài"));
    await idle();
    expect(first.result.current.status).toBe("error");
    expect(readDraftBackup("lesson-plan:L1")?.value).toBe("quá dài");
    first.unmount();
    sent.length = 0;

    const second = setup();
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(second.result.current.value).toBe("quá dài");
    expect(second.result.current.status).toBe("error");
    expect(sent).toHaveLength(0);
    respond = () => ({ ok: true, data: { version: 1 } });
    act(() => second.result.current.update("vừa"));
    await idle();
    expect(second.result.current.status).toBe("saved");
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
  });

  it("TC-A06: says so when the device cannot keep a copy", async () => {
    const full = vi.spyOn(Storage.prototype, "setItem");
    full.mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    try {
      respond = () => ({ ok: false, code: "NETWORK_ERROR" });
      const { result } = setup();
      act(() => result.current.update("x"));
      await idle();
      expect(result.current.status).toBe("error");
      expect(result.current.unprotected).toBe(true);
      expect(result.current.value).toBe("x");
    } finally {
      full.mockRestore();
    }
  });

  it("TC-A07: a late answer never writes into the next account", async () => {
    let answer: (result: Saved) => void = () => undefined;
    respond = () => new Promise((resolve) => (answer = resolve));
    const { result } = setup();
    act(() => result.current.update("của tài khoản cũ"));
    await idle();
    activateDraftScope({ userId: "u2", workspaceId: "w2" });
    writeDraftBackup("lesson-plan:L1", "của tài khoản mới", 3);
    await act(async () => {
      answer({ ok: false, code: "NETWORK_ERROR" });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(readDraftBackup("lesson-plan:L1")?.value).toBe("của tài khoản mới");
  });

  it("TC-A13: a copy of an older draft never saves itself into a new draft with the same version", async () => {
    respond = () => ({ ok: false, code: "NETWORK_ERROR" });
    const first = setup({ version: 1, generation: "A", initial: "A1" });
    act(() => first.result.current.update("của bản A"));
    await idle();
    first.unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    sent.length = 0;
    const second = setup({ version: 1, generation: "B", initial: "B1" });
    expect(second.result.current.status).toBe("conflict");
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(sent).toHaveLength(0);
  });

  it("follows the draft identity returned by the first save", async () => {
    respond = (call) => ({
      ok: true,
      data: { version: call.expectedVersion + 1, generation: "A" },
    });
    const { result } = setup({ generation: "new" });
    act(() => result.current.update("1"));
    await idle();
    act(() => result.current.update("2"));
    await idle();
    expect(sent).toEqual([
      { value: "1", expectedVersion: 0, generation: "new" },
      { value: "2", expectedVersion: 1, generation: "A" },
    ]);
    expect(result.current.generation()).toBe("A");
  });

  it("adopts a replaced draft even when its version is lower", () => {
    const view = setup({
      version: 4,
      generation: "A",
      remote: { value: "", version: 4, generation: "A" },
    });
    view.rerender({
      version: 4,
      generation: "A",
      remote: { value: "đề mới", version: 0, generation: "B" },
    });
    expect(view.result.current.value).toBe("đề mới");
    expect(view.result.current.version()).toBe(0);
    expect(view.result.current.generation()).toBe("B");
  });

  it("treats a save whose answer was lost as saved when the server has the same text", async () => {
    respond = () => ({ ok: false, code: "LESSON_PLAN_STALE" });
    server = { value: "giống hệt", version: 1 };
    const { result } = setup();
    act(() => result.current.update("giống hệt"));
    await idle();
    expect(result.current.status).toBe("saved");
    expect(result.current.version()).toBe(1);
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
  });

  it("TC-A11: discardWith() sends no save, drops local text only on success", async () => {
    const { result, unmount } = setup();
    act(() => result.current.update("chưa lưu"));
    let outcome: ApiResult = { ok: false, code: "ASSIGNMENT_DRAFT_STALE" };
    const run = () =>
      act(async () => {
        await result.current.discardWith(async () => {
          await vi.advanceTimersByTimeAsync(AUTOSAVE_IDLE_MS * 3);
          return outcome;
        });
      });
    await run();
    expect(sent).toHaveLength(0);
    expect(result.current.value).toBe("chưa lưu");
    expect(readDraftBackup("lesson-plan:L1")?.value).toBe("chưa lưu");
    outcome = { ok: true, data: null };
    await run();
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
    unmount();
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(sent).toHaveLength(0);
  });
});

describe("draft-backup", () => {
  const other = { userId: "u2", workspaceId: "w2" };
  beforeEach(() => {
    localStorage.clear();
    activateDraftScope(teacher);
  });

  it("stores copies under the signed-in account and workspace", () => {
    writeDraftBackup("lesson-plan:L1", "x", 1);
    expect(Object.keys(localStorage)).toEqual([
      "qllh:draft:w1:u1:lesson-plan:L1",
    ]);
  });

  it("removes the previous account's copies when another account signs in", () => {
    localStorage.setItem("other", "1");
    localStorage.setItem("qllh:draft:lesson-plan:L0", "bản kiểu cũ");
    writeDraftBackup("lesson-plan:L1", "bí mật", 1);
    activateDraftScope(other);
    expect(readDraftBackup("lesson-plan:L1")).toBeNull();
    expect(Object.keys(localStorage)).toEqual(["other"]);
  });

  it("keeps the copies when the same account signs in again", () => {
    writeDraftBackup("lesson-plan:L1", "đang soạn", 1);
    activateDraftScope(teacher);
    expect(readDraftBackup("lesson-plan:L1")?.value).toBe("đang soạn");
  });

  it("expires old copies", () => {
    const old = Date.now() - 8 * 24 * 60 * 60 * 1000;
    writeDraftBackup("attendance:A", {}, 1, old);
    writeDraftBackup("attendance:B", {}, 3);
    purgeExpiredDraftBackups();
    expect(localStorage.length).toBe(1);
    expect(readDraftBackup("attendance:B")).not.toBeNull();
  });

  it("clears every copy on sign-out but leaves other app keys", () => {
    localStorage.setItem("other", "1");
    writeDraftBackup("lesson-plan:L1", "x", 1);
    writeDraftBackup("syllabus:C1", "y", 1);
    clearDraftBackups();
    expect(Object.keys(localStorage)).toEqual(["other"]);
    writeDraftBackup("syllabus:C1", "y", 1);
    clearScopedDraftBackups();
    expect(Object.keys(localStorage)).toEqual(["other"]);
  });

  it("keeps copies for errors that can be retried, including an expired session", () => {
    for (const code of [
      "NETWORK_ERROR",
      "HTTP_503",
      "RATE_LIMITED",
      "INTERNAL_ERROR",
      "MAINTENANCE_MODE",
      "UNAUTHENTICATED",
    ])
      expect(isTransientSaveError(code)).toBe(true);
    for (const code of ["LESSON_PLAN_LOCKED", "HTTP_403", "ACCOUNT_NOT_ACTIVE"])
      expect(isTransientSaveError(code)).toBe(false);
  });
});
