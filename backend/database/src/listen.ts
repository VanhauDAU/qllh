import pg from "pg";

/**
 * Kết nối LISTEN bền (ADR 0012): một `pg.Client` riêng, không thuộc pool của
 * Prisma, tự kết nối lại với backoff khi mất kết nối. Dùng cho worker (đánh thức
 * outbox) và web (đẩy thông báo qua SSE). Chỉ server — không import vào client.
 */

export const REALTIME_CHANNEL = "qllh_realtime";
export const OUTBOX_CHANNEL = "qllh_outbox";

const CHANNEL_NAME = /^[a-z_][a-z0-9_]*$/;
const PING_MS = 60_000;

export type PgListener = {
  /** Đang LISTEN thật (đã kết nối và đăng ký kênh). */
  connected(): boolean;
  close(): Promise<void>;
};

export type ListenOptions = {
  url?: string;
  channels: readonly string[];
  onNotify: (channel: string, payload: string) => void;
  /** Gọi mỗi lần LISTEN thành công; `first` = lần đầu (không phải nối lại). */
  onConnect?: (info: { first: boolean }) => void;
  onError?: (error: unknown) => void;
  minDelayMs?: number;
  maxDelayMs?: number;
};

export function defaultDatabaseUrl() {
  return (
    process.env.DATABASE_URL ??
    "postgresql://qllh_app:local_application_password@localhost:55432/qllh"
  );
}

export function listenChannels(options: ListenOptions): PgListener {
  for (const channel of options.channels)
    if (!CHANNEL_NAME.test(channel))
      throw new Error(`Invalid LISTEN channel: ${channel}`);
  const minDelay = options.minDelayMs ?? 1_000;
  const maxDelay = options.maxDelayMs ?? 30_000;
  let client: pg.Client | null = null;
  let ready = false;
  let closed = false;
  let everConnected = false;
  let delay = minDelay;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const teardown = () => {
    ready = false;
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
    const old = client;
    client = null;
    if (old) {
      old.removeAllListeners();
      // Lỗi muộn của client cũ không được làm sập tiến trình.
      old.on("error", () => {});
      void old.end().catch(() => {});
    }
  };

  const scheduleRetry = (error?: unknown) => {
    if (closed) return;
    if (error) options.onError?.(error);
    teardown();
    if (retryTimer) return;
    const wait = delay;
    delay = Math.min(delay * 2, maxDelay);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void connect();
    }, wait);
    retryTimer.unref?.();
  };

  const connect = async () => {
    if (closed) return;
    const next = new pg.Client({
      connectionString: options.url ?? defaultDatabaseUrl(),
      keepAlive: true,
      application_name: "qllh-listen",
    });
    client = next;
    next.on("error", (error) => scheduleRetry(error));
    next.on("end", () => scheduleRetry());
    next.on("notification", (message) => {
      options.onNotify(message.channel, message.payload ?? "");
    });
    try {
      await next.connect();
      for (const channel of options.channels)
        await next.query(`LISTEN ${channel}`);
      if (closed || client !== next) return;
      ready = true;
      delay = minDelay;
      // Phát hiện kết nối "chết im" (NAT, proxy) mà TCP keepalive chưa kịp báo.
      pingTimer = setInterval(() => {
        void next.query("SELECT 1").catch((error) => scheduleRetry(error));
      }, PING_MS);
      pingTimer.unref?.();
      const first = !everConnected;
      everConnected = true;
      options.onConnect?.({ first });
    } catch (error) {
      if (client === next) scheduleRetry(error);
    }
  };

  void connect();

  return {
    connected: () => ready,
    async close() {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      teardown();
    },
  };
}
