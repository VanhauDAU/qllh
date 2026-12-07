import { createServer } from "node:http";
import { db } from "@qllh/database";
import {
  logger,
  newQueue,
  mailer,
  mailSchema,
  ensureBucket,
} from "@qllh/services";
const boss = newQueue();
boss.on("error", (err) => logger.error({ err }, "worker queue error"));
await boss.start();
await ensureBucket();
await boss.work("email", async (jobs) => {
  for (const job of jobs) {
    const data = mailSchema.parse(job.data);
    await mailer.sendMail({
      ...data,
      from: process.env.SMTP_FROM ?? "QLLH <hello@qllh.local>",
      messageId: `<${job.id}@qllh.local>`,
    });
    logger.info({ jobId: job.id }, "email delivered");
  }
});
const server = createServer(async (_req, res) => {
  try {
    await db.$queryRaw`SELECT 1`;
    await boss.getQueue("email");
    res.writeHead(200).end("ok");
  } catch {
    res.writeHead(503).end("unavailable");
  }
}).listen(3001, "0.0.0.0");
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, async () => {
    server.close();
    await boss.stop();
    await db.$disconnect();
    process.exit(0);
  });
logger.info("QLLH worker ready");
