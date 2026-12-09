import { spawnSync } from "node:child_process";

const directUrl = process.env.DATABASE_URL_UNPOOLED;
if (process.env.VERCEL_ENV === "production" && directUrl) {
  // Use Neon's direct connection for schema changes. Runtime queries use the pool.
  const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: directUrl },
    stdio: "inherit",
  });
  if (result.error || result.status !== 0) process.exit(result.status ?? 1);
}
