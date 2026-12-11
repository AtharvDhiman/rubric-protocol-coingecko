# Production PostgreSQL roles

The Vercel web app uses `rubric_runtime` through a TLS-verified pooled connection. The reviewed migration workflow uses `rubric_migrator` through a TLS-verified direct connection. The migration role owns the checked-in Prisma objects. The platform administrator continues to own the database.

## Provision and verify

1. On an isolated clone, apply the checked-in Prisma migrations and then run `infra/postgres/rubric-roles.sql` as the existing Rubric object owner. Set each login credential separately using the database provider's credential workflow or `psql \password`. Repeat against production once the clone's grants and the application's read/write paths pass.
2. Store the direct migration URL in the `rubric-database-migrations` GitHub environment as `RUBRIC_MIGRATION_DATABASE_URL`. Restrict that environment to protected branches. The workflow dispatches from `main`, verifies the migration role, and checks or applies the reviewed Prisma migrations.
3. Keep the last healthy Vercel release serving requests during the credential change. Supply only the pooled runtime URL as Vercel's sensitive `DATABASE_URL`, and set `RUBRIC_DATABASE_MODE=separated`. Remove integration-provided owner credentials from the web project. The production build fails unless it observes TLS, the required runtime reads and writes, and absence of owner privileges, role memberships and migration access.
4. Verify the new deployment's own build log and run the public read and finalized Devnet receipt checks. Observe a due scheduler job on the new deployment before claiming that queued background writes have been verified. Record any remaining access from historical deployments separately. If rollback is necessary, rebuild the prior working application on the scoped credential and recheck its database compatibility before promotion.

When adding a Prisma table, grant only the SQL operations the application uses in the same reviewed migration. The runtime can read evidence necessary for the application, so wallet ownership checks in the app remain necessary for privacy. Protect the migration environment and keep its login available only for reviewed operational work. The owner must review credential invalidation for legacy deployments separately from the role cutover.
