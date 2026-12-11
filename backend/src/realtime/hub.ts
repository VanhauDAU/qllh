import { z } from "zod";
import type { ListenOptions, PgListener } from "@qllh/database/listen";

/** Trùng `REALTIME_CHANNEL` của `@qllh/database/listen` (giữ hub không phụ thuộc pg). */
const REALTIME_CHANNEL = "qllh_realtime";

/**
 * Hub realtime của tiến trình web (ADR 0012): một kết nối LISTEN dùng chung,
 * chia tín hiệu theo userId cho các luồng SSE đang mở. Tín hiệu chỉ có định
 * danh thông báo; nội dung luôn tải lại qua API đã kiểm quyền (NOTIFY-005).
 */

export type RealtimeEvent =
  | { type: "notification"; id: string; kind: string; category: string }
  /** Có thể đã lỡ tín hiệu (vừa nối lại LISTEN): client tải lại toàn bộ. */
  | { type: "resync" };

export type RealtimeListener = (event: RealtimeEvent) => void;

export const REALTIME_LIMITS = { perUser: 10, total: 1000 } as const;

const payloadSchema = z.object({
  u: z.string().min(1).max(191),
  id: z.string().min(1).max(191),
  k: z.string().min(1).max(100),
  c: z.string().min(1).max(30),
});

export type StartListener = (
  options: Pick<ListenOptions, "channels" | "onNotify" | "onConnect">,
) => PgListener;

export class RealtimeHub {
  private readonly subscribers = new Map<string, Set<RealtimeListener>>();
  private total = 0;
  private listener: PgListener | null = null;

  constructor(private readonly startListener: StartListener) {}

  /** Số luồng đang mở (cho kiểm thử/giám sát). */
  size() {
    return this.total;
  }

  /** LISTEN đang hoạt động (false trước kết nối đầu tiên hoặc khi đang nối lại). */
  connected() {
    return this.listener?.connected() ?? false;
  }

  /**
   * Đăng ký nhận tín hiệu của một người dùng. Trả `null` khi vượt giới hạn
   * kết nối (người gọi trả 503); ngược lại trả hàm hủy đăng ký.
   */
  subscribe(userId: string, listener: RealtimeListener): (() => void) | null {
    const set = this.subscribers.get(userId) ?? new Set<RealtimeListener>();
    if (
      set.size >= REALTIME_LIMITS.perUser ||
      this.total >= REALTIME_LIMITS.total
    )
      return null;
    set.add(listener);
    this.subscribers.set(userId, set);
    this.total += 1;
    this.ensureListening();
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      set.delete(listener);
      this.total -= 1;
      if (!set.size) this.subscribers.delete(userId);
    };
  }

  /** Nhận payload thô từ kênh `qllh_realtime`; payload sai dạng bị bỏ qua. */
  dispatch(raw: string) {
    let parsed: z.infer<typeof payloadSchema>;
    try {
      const result = payloadSchema.safeParse(JSON.parse(raw));
      if (!result.success) return;
      parsed = result.data;
    } catch {
      return;
    }
    const set = this.subscribers.get(parsed.u);
    if (!set) return;
    const event: RealtimeEvent = {
      type: "notification",
      id: parsed.id,
      kind: parsed.k,
      category: parsed.c,
    };
    for (const listener of [...set]) safeCall(listener, event);
  }

  /** Gửi `resync` cho mọi luồng (sau khi LISTEN nối lại). */
  resyncAll() {
    for (const set of this.subscribers.values())
      for (const listener of [...set]) safeCall(listener, { type: "resync" });
  }

  async close() {
    await this.listener?.close();
    this.listener = null;
  }

  private ensureListening() {
    if (this.listener) return;
    this.listener = this.startListener({
      channels: [REALTIME_CHANNEL],
      onNotify: (_channel, payload) => this.dispatch(payload),
      onConnect: ({ first }) => {
        if (!first) this.resyncAll();
      },
    });
  }
}

function safeCall(listener: RealtimeListener, event: RealtimeEvent) {
  try {
    listener(event);
  } catch {
    // Một luồng hỏng không được chặn các luồng khác.
  }
}
