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

type Sent = { value: string; expectedVersion: number };
const sent: Sent[] = [];
let respond: (call: Sent) => ApiResult<{ version: number }> = (call) => ({
  ok: true,
  data: { version: call.expectedVersion + 1 },
});
let server = { value: "server", version: 5 };

function setup(
  props: Partial<{
    initial: string;
    version: number;
    backupKey: string;
    remote: { value: string; version: number };
  }> = {},
) {
  return renderHook(
    (current: typeof props) =>
      useVersionedAutosave<string>({
        initial: current.initial ?? "",
        version: current.version ?? 0,
        save: async (value, expectedVersion) => {
          const call = { value, expectedVersion };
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
