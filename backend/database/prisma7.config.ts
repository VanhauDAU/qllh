import { defineConfig } from "prisma/config";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import path from "node:path";
const envPath = path.join(import.meta.dirname, "../.env");
if (existsSync(envPath)) loadEnvFile(envPath);
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://qllh_app:local_application_password@localhost:55432/qllh",
  },
});
