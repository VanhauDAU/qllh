// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SubmitDecision } from "@qllh/domain/client";
import {
  deadlineLabel,
  draftSaveText,
  submitBlock,
} from "../../frontend/src/features/m05/submissions/submission-view";
import { teacherDueIso } from "../../frontend/src/features/m05/submissions/teacher-due";
import { useSubmissionRecording } from "../../frontend/src/features/m05/submissions/use-submission-recording";

const now = new Date("2026-12-12T10:00:00Z");
const allowed = {
  allowed: true,
  replaces: false,
  late: false,
  reason: null,
} as const;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("M05-03 · hiển thị hạn và lý do khóa nút", () => {
  it("bài không hạn, còn 3 giờ, hạn cũ và hạn xa", () => {
    expect(deadlineLabel(null, now)).toEqual({ kind: "none" });
    expect(deadlineLabel("2026-12-12T13:00:00Z", now)).toEqual({
      kind: "relative",
      quantity: 3,
      unit: "hour",
    });
    expect(deadlineLabel("2026-12-12T09:59:59Z", now)).toEqual({
      kind: "absolute",
    });
    expect(deadlineLabel("2027-01-01T00:00:00Z", now)).toEqual({
      kind: "absolute",
    });
  });

  it("ưu tiên quyền, tệp đang kiểm tra hoặc lỗi, xung đột, rồi nội dung", () => {
    const input = {
      decision: allowed as SubmitDecision,
      uploading: false,
      files: [],
      hasContent: false,
      saveStatus: null,
    };
    expect(submitBlock(input)).toEqual({ kind: "empty" });
    expect(submitBlock({ ...input, uploading: true })).toEqual({
      kind: "upload",
      count: 1,
    });
    expect(
      submitBlock({
        ...input,
        files: [{ status: "SCANNING" }, { status: "PENDING" }],
      }),
    ).toEqual({ kind: "upload", count: 2 });
    expect(submitBlock({ ...input, files: [{ status: "REJECTED" }] })).toEqual({
      kind: "files",
    });
    expect(
      submitBlock({ ...input, hasContent: true, saveStatus: "conflict" }),
    ).toEqual({ kind: "conflict" });
    expect(
      submitBlock({ ...input, hasContent: true, saveStatus: "pending" }),
    ).toBeNull();
    expect(
      submitBlock({
        ...input,
        uploading: true,
        decision: {
          allowed: false,
          replaces: false,
          late: false,
          reason: "RETURNED_NEEDS_RESUBMIT",
        },
      }),
    ).toEqual({ kind: "policy", reason: "RETURNED_NEEDS_RESUBMIT" });
  });

  it("TC-A16: chỉ nói Đã lưu khi máy chủ đã nhận bản nháp", () => {
    const view = (
      status: Parameters<typeof draftSaveText>[0]["status"],
      patch = {},
    ) =>
      draftSaveText({ status, reachable: true, unprotected: false, ...patch });
    expect(view(null)).toBe("m05SubmissionsSaved");
    expect(view("saved")).toBe("m05SubmissionsSaved");
    expect(view("pending")).toBe("m04ProgramEditing");
    expect(view("saving")).toBe("formSaving");
    expect(view("error")).toBe("m05SubmissionsSaveError");
    expect(view("conflict")).toBe("autosaveConflictStatus");
    expect(view("conflict", { reachable: false })).toBe(
      "autosaveConflictStatus",
    );
    expect(view("pending", { reachable: false })).toBe("m05SubmissionsOffline");
    // Máy không giữ được bản sao thì không được nói "vẫn còn trên thiết bị".
    expect(view("error", { reachable: false, unprotected: true })).toBe(
      "autosaveNotKept",
    );
  });

  it("đọc hạn giáo viên theo múi giờ của lớp", () => {
    expect(teacherDueIso("2026-12-12T20:00", "Asia/Ho_Chi_Minh")).toBe(
      "2026-12-12T13:00:00.000Z",
    );
    expect(teacherDueIso("", "Asia/Ho_Chi_Minh")).toBeNull();
    expect(
      teacherDueIso("2026-03-08T02:30", "America/New_York"),
    ).toBeUndefined();
  });
});

class MockRecorder {
  static isTypeSupported(type: string) {
    return type === "audio/mp4";
  }
  state: RecordingState = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["audio"]) });
    this.onstop?.();
  }
}

function mockDevices(denied = false) {
  const stop = vi.fn();
  const getUserMedia = denied
    ? vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError"))
    : vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
  vi.stubGlobal("MediaRecorder", MockRecorder);
  vi.stubGlobal("AudioContext", undefined);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const url = class extends URL {
    static createObjectURL = vi.fn(() => "blob:mock");
    static revokeObjectURL = vi.fn();
  };
  vi.stubGlobal("URL", url);
  return { stop, url };
}

describe("M05-03 · ghi âm", () => {
  it("tự dừng sau 10 phút, phát bản nháp rồi giải phóng micrô và URL", async () => {
    vi.useFakeTimers();
    const { stop, url } = mockDevices();
    const { result, unmount } = renderHook(useSubmissionRecording);
    await act(async () => {
      await result.current.start("Bản ghi");
    });
    expect(result.current.stage).toBe("recording");
    act(() => vi.advanceTimersByTime(599_999));
    expect(result.current.stage).toBe("recording");
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toMatchObject({
      stage: "review",
      elapsed: 600,
      url: "blob:mock",
    });
    expect(result.current.file).toMatchObject({
      name: "Bản ghi.m4a",
      type: "audio/mp4",
      size: 5,
    });
    expect(stop).toHaveBeenCalledTimes(1);
    unmount();
    expect(url.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });

  it("hiện hướng dẫn khi quyền micrô bị từ chối", async () => {
    mockDevices(true);
    const { result } = renderHook(useSubmissionRecording);
    await act(async () => {
      await result.current.start("Bản ghi");
    });
    expect(result.current).toMatchObject({
      stage: "idle",
      failure: "permission",
    });
  });

  it("dừng luồng micrô nếu đã rời màn khi trình duyệt cấp quyền", async () => {
    mockDevices();
    const stop = vi.fn();
    let resolve!: (stream: unknown) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const { result, unmount } = renderHook(useSubmissionRecording);
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.start("Bản ghi");
    });
    unmount();
    resolve({ getTracks: () => [{ stop }] });
    await pending;
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
