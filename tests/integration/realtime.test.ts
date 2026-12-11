import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createDatabaseClient, systemTransaction } from "@qllh/database";
import {
  listenChannels,
  OUTBOX_CHANNEL,
  REALTIME_CHANNEL,
  type PgListener,
} from "@qllh/database/listen";
import {
  RealtimeHub,
  type RealtimeEvent,
} from "../../backend/src/realtime/hub";

/*
 * ADR 0012: trigger pg_notify trên Notification/OutboxEvent → hub chuyển đúng
 * người nhận. Dữ liệu tạm theo `suffix`, dọn sau khi chạy.
 */
const url = new URL(process.env.DATABASE_URL!);
url.username = "qllh";
url.password = process.env.DB_PASSWORD!;
const admin = createDatabaseClient(url.toString());
const suffix = randomUUID();
const alice = `rt-alice-${suffix}`;
const bob = `rt-bob-${suffix}`;
let hub: RealtimeHub;
let outbox: PgListener;
const outboxSignals: string[] = [];

function until(check: () => boolean, ms = 5000) {
  return new Promise<void>((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - started > ms) return reject(new Error("timeout"));
      setTimeout(tick, 20);
    };
    tick();
  });
}

function connected(listener: { connected(): boolean }) {
  return until(() => listener.connected());
}

beforeAll(async () => {
  await admin.user.createMany({
    data: [alice, bob].map((id) => ({
      id,
      name: id,
      email: `${id}@example.invalid`,
      role: "STUDENT" as const,
    })),
  });
  hub = new RealtimeHub((options) => listenChannels(options));
  outbox = listenChannels({
    channels: [OUTBOX_CHANNEL],
    onNotify: (channel) => outboxSignals.push(channel),
  });
  await connected(outbox);
});

afterAll(async () => {
  await hub.close();
  await outbox.close();
  await admin.notification.deleteMany({
    where: { userId: { in: [alice, bob] } },
  });
  await admin.outboxEvent.deleteMany({
    where: { dedupeKey: { startsWith: `rt-${suffix}` } },
  });
  await admin.user.deleteMany({ where: { id: { in: [alice, bob] } } });
  await admin.$disconnect();
});

const notification = (userId: string, kind: string) => ({
  userId,
  category: "ATTENDANCE",
  kind,
  targetType: "AbsenceRequest",
  targetId: `target-${suffix}`,
  outboxEventId: `outbox-${randomUUID()}`,
  params: { className: "Lớp bí mật", count: 1 },
});

it("delivers a committed notification only to its recipient, with ids only", async () => {
  const forAlice: RealtimeEvent[] = [];
  const forBob: RealtimeEvent[] = [];
  const offAlice = hub.subscribe(alice, (event) => forAlice.push(event))!;
  const offBob = hub.subscribe(bob, (event) => forBob.push(event))!;
  await connected(hub);
  // Như worker: createMany (không RETURNING — RLS chỉ cho chủ sở hữu đọc).
  const data = notification(alice, "absence_approved");
  await systemTransaction(`rt-${suffix}`, (tx) =>
    tx.notification.createMany({ data: [data] }),
  );
  const created = await admin.notification.findFirstOrThrow({
    where: { outboxEventId: data.outboxEventId },
    select: { id: true },
  });
  await until(() => forAlice.length > 0);
  expect(forAlice).toEqual([
    {
      type: "notification",
      id: created.id,
      kind: "absence_approved",
      category: "ATTENDANCE",
    },
  ]);
  // Tín hiệu không mang dữ liệu nghiệp vụ (tên lớp…) — NOTIFY-011.
  expect(JSON.stringify(forAlice)).not.toContain("Lớp bí mật");
  await new Promise((r) => setTimeout(r, 200));
  expect(forBob).toEqual([]);
  offAlice();
  offBob();
});

it("does not signal anything when the transaction rolls back", async () => {
  const events: RealtimeEvent[] = [];
  const off = hub.subscribe(alice, (event) => events.push(event))!;
  await connected(hub);
  await expect(
    systemTransaction(`rt-${suffix}`, async (tx) => {
      await tx.notification.createMany({
        data: [notification(alice, "absence_rejected")],
      });
      throw new Error("rollback");
    }),
  ).rejects.toThrow("rollback");
  await new Promise((r) => setTimeout(r, 300));
  expect(events).toEqual([]);
  off();
});

it("wakes the outbox worker when an outbox event commits", async () => {
  outboxSignals.length = 0;
  await admin.outboxEvent.create({
    data: {
      type: "realtime.test",
      dedupeKey: `rt-${suffix}-outbox`,
      payload: {},
      // Đã phát sẵn: worker local (nếu đang chạy) không xử lý sự kiện thử.
      publishedAt: new Date(),
    },
  });
  await until(() => outboxSignals.length > 0);
  expect(outboxSignals).toContain(OUTBOX_CHANNEL);
  expect(outboxSignals).not.toContain(REALTIME_CHANNEL);
});
