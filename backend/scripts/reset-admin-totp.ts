import { randomUUID } from "node:crypto";
import { db } from "@qllh/database";

function argument(name: string) {
  const prefix = `--${name}=`;
  return process.argv
    .find((value) => value.startsWith(prefix))
    ?.slice(prefix.length);
}

const email = argument("email")?.trim().toLocaleLowerCase("en-US");
const reason = argument("reason")?.trim();
const confirmation = argument("confirm");

if (!email || !reason || confirmation !== "RESET_ADMIN_TOTP")
  throw new Error(
    "Usage: pnpm admin:reset-totp --email=... --reason=... --confirm=RESET_ADMIN_TOTP",
  );

try {
  const result = await db.$transaction(async (tx) => {
    const admin = await tx.user.findUnique({ where: { email } });
    if (!admin || admin.role !== "ADMIN" || admin.status === "DELETED")
      throw new Error("Active Admin not found");
    await tx.twoFactor.deleteMany({ where: { userId: admin.id } });
    await tx.user.update({
      where: { id: admin.id },
      data: { twoFactorEnabled: false, credentialVersion: { increment: 1 } },
    });
    await tx.session.deleteMany({ where: { userId: admin.id } });
    await tx.auditEvent.create({
      data: {
        action: "admin.totp.break-glass-reset",
        targetType: "User",
        targetId: admin.id,
        reason,
        requestId: `break-glass-${randomUUID()}`,
        before: { twoFactorEnabled: true },
        after: { twoFactorEnabled: false, sessionsRevoked: true },
      },
    });
    return admin.id;
  });
  process.stdout.write(
    `TOTP reset completed for Admin ${result}; all sessions were revoked.\n`,
  );
} finally {
  await db.$disconnect();
}
