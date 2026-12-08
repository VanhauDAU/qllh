import { randomUUID } from "node:crypto";
import { db } from "@qllh/database";
import { bootstrapAdmin } from "@qllh/services";

function argument(name: string) {
  const prefix = `--${name}=`;
  return process.argv
    .find((value) => value.startsWith(prefix))
    ?.slice(prefix.length);
}

const name = argument("name");
const email = argument("email");
const phone = argument("phone");
const confirmation = argument("confirm");

if (!name || !email || !phone || confirmation !== "BOOTSTRAP_ADMIN") {
  throw new Error(
    "Usage: pnpm admin:bootstrap --name=... --email=... --phone=... --confirm=BOOTSTRAP_ADMIN",
  );
}

try {
  const result = await bootstrapAdmin(
    { name, email, phone },
    `bootstrap-${randomUUID()}`,
  );
  process.stdout.write(
    `Admin activation queued for ${result.email}; no password or token was printed.\n`,
  );
} finally {
  await db.$disconnect();
}
