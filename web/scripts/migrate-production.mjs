import { spawnSync } from "node:child_process";
import { inspectDatabaseAccess } from "./inspect-db-access.mjs";

const directUrl = process.env.DATABASE_URL_UNPOOLED;
if (process.env.VERCEL_ENV === "production" && directUrl) {
  // Use Neon's direct connection for schema changes. Runtime queries use the pool.
  const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: directUrl },
    stdio: "inherit",
  });
  if (result.error || result.status !== 0) process.exit(result.status ?? 1);
}

if (process.env.VERCEL_ENV === "production") {
  const { runtime, migration, ...comparison } = await inspectDatabaseAccess();
  // Vercel truncates build log entries, so emit each principal's report separately.
  console.log("[db-access-comparison]", JSON.stringify(comparison));
  console.log("[db-runtime-access]", JSON.stringify(runtime));
  console.log("[db-migration-access]", JSON.stringify(migration));
}
