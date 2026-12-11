import { inspectDatabaseAccess } from "./inspect-db-access.mjs";

if (process.env.VERCEL_ENV === "production") {
  if (process.env.RUBRIC_DATABASE_MODE !== "separated") {
    throw new Error("Production requires separate Rubric runtime and migration roles.");
  }
  const legacyKeys = [
    "DATABASE_URL_UNPOOLED", "POSTGRES_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL_NON_POOLING",
    "POSTGRES_URL_NO_SSL", "PGPASSWORD", "POSTGRES_PASSWORD",
  ];
  if (legacyKeys.some(key => process.env[key])) {
    throw new Error("Remove the provider's owner credentials from the Vercel project before deploying.");
  }

  const { runtime, migration, ...comparison } = await inspectDatabaseAccess();
  const attrs = runtime.attributes;
  const tables = runtime.app_tables;
  if (runtime.status !== "inspected" || !runtime.clientTls || !runtime.uses_login_role || runtime.can_create_in_schema ||
      !attrs || attrs.databaseOwner || attrs.createInDatabase || attrs.superuser || attrs.createRole ||
      attrs.createDatabase || attrs.bypassRls || runtime.memberships?.direct !== 0 ||
      runtime.memberships?.inherited !== 0 || runtime.memberships?.settable !== 0) {
    throw new Error("The production runtime role must use TLS and be free of administrative privileges and memberships.");
  }
  for (const table of [tables?.Task, tables?.SettlementAttempt, tables?.ScoutTick]) {
    if (!table?.select || !table.insert || !table.update || table.owner || table.truncate || table.grantSelect) {
      throw new Error("The production runtime role is missing scoped task, settlement or scheduler privileges.");
    }
  }
  const journal = tables?._prisma_migrations;
  if (tables?.Task.delete || tables?.SettlementAttempt.delete || !tables?.HumanReviewHold?.insert ||
      tables?.HumanReviewHold.update || tables?.HumanReviewHold.delete || tables?.HumanReviewHold.truncate ||
      !tables?.MarketStreamHealth?.select || !tables?.MarketStreamEvent?.select ||
      !journal || journal.owner || journal.select || journal.insert || journal.update || journal.delete || journal.truncate) {
    throw new Error("Production runtime grants do not match the evidence and migration boundary.");
  }

  // Vercel truncates build log entries, so emit each principal's report separately.
  console.log("[db-access-comparison]", JSON.stringify(comparison));
  console.log("[db-runtime-access]", JSON.stringify(runtime));
  console.log("[db-migration-access]", JSON.stringify(migration));
}
