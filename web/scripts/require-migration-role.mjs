import { inspectDatabaseAccess } from "./inspect-db-access.mjs";

const { migration } = await inspectDatabaseAccess({ DATABASE_URL_UNPOOLED: process.env.DATABASE_URL });
const attrs = migration.attributes;
if (migration.status !== "inspected" || !migration.clientTls || !migration.can_create_in_schema ||
    !migration.app_tables?._prisma_migrations?.owner || !migration.app_tables?.Task?.owner ||
    !attrs || attrs.databaseOwner || attrs.superuser || attrs.createRole || attrs.createDatabase ||
    attrs.createInDatabase || attrs.bypassRls || !migration.uses_login_role ||
    migration.memberships?.direct !== 0 || migration.memberships?.inherited !== 0 || migration.memberships?.settable !== 0) {
  throw new Error("The migration connection must own the Rubric objects and have no database-owner or administrative privileges.");
}
console.log("Verified the scoped Rubric migration role.");
