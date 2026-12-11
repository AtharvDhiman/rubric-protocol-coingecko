-- Run once as the current Rubric object owner in the intended database.
-- psql -X -v ON_ERROR_STOP=1 -v app_schema=public -f infra/postgres/rubric-roles.sql
-- Set the two login passwords separately using psql \password.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SELECT current_database() AS app_database \gset

CREATE ROLE rubric_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE rubric_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT rubric_migrator TO CURRENT_USER WITH SET TRUE;
GRANT CONNECT ON DATABASE :"app_database" TO rubric_runtime, rubric_migrator;
GRANT USAGE ON SCHEMA :"app_schema" TO rubric_runtime;
GRANT USAGE, CREATE ON SCHEMA :"app_schema" TO rubric_migrator;
ALTER ROLE rubric_runtime IN DATABASE :"app_database" SET search_path TO :"app_schema";
ALTER ROLE rubric_migrator IN DATABASE :"app_database" SET search_path TO :"app_schema";

-- Transfer only the checked-in Prisma objects. Leave database and schema ownership,
-- unrelated objects, tables' contents, and any existing application grants alone.
SELECT format('ALTER TABLE %I.%I OWNER TO rubric_migrator', :'app_schema', table_name)
FROM unnest(ARRAY[
  'Task', 'HumanReviewHold', 'AutomationLease', 'SettlementAttempt', 'AutomationMonitor',
  'CoinGeckoUsage', 'MarketAgent', 'MarketRun', 'ScoutHeartbeat', 'ScoutTick',
  'MarketSnapshot', 'MarketCommand', 'ScoutNotification', 'MarketStreamHealth',
  'MarketStreamEvent', 'TelegramSubscription', 'TelegramDelivery', '_prisma_migrations'
]) AS tables(table_name) \gexec
ALTER TYPE :"app_schema"."TaskState" OWNER TO rubric_migrator;
GRANT USAGE ON TYPE :"app_schema"."TaskState" TO rubric_runtime;

-- Upserts need SELECT, INSERT and UPDATE. Evidence append paths need SELECT and INSERT.
GRANT SELECT, INSERT, UPDATE ON
  :"app_schema"."Task", :"app_schema"."SettlementAttempt", :"app_schema"."AutomationMonitor",
  :"app_schema"."MarketAgent", :"app_schema"."ScoutHeartbeat", :"app_schema"."TelegramSubscription",
  :"app_schema"."TelegramDelivery"
TO rubric_runtime;
GRANT SELECT, INSERT ON :"app_schema"."HumanReviewHold" TO rubric_runtime;
GRANT SELECT ON :"app_schema"."MarketStreamHealth", :"app_schema"."MarketStreamEvent" TO rubric_runtime;
GRANT SELECT, INSERT, DELETE ON :"app_schema"."MarketSnapshot", :"app_schema"."MarketCommand" TO rubric_runtime;

-- These rows participate in bounded, existing lease or retention deletes.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  :"app_schema"."AutomationLease", :"app_schema"."CoinGeckoUsage", :"app_schema"."MarketRun",
  :"app_schema"."ScoutTick", :"app_schema"."ScoutNotification"
TO rubric_runtime;

-- Abort if a database- or schema-wide inherited grant defeats the runtime boundary.
SELECT (
  NOT pg_catalog.has_schema_privilege('rubric_runtime', :'app_schema', 'CREATE')
  AND NOT pg_catalog.has_database_privilege('rubric_runtime', current_database(), 'CREATE')
  AND NOT pg_catalog.has_table_privilege('rubric_runtime', format('%I._prisma_migrations', :'app_schema'), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
  AND NOT pg_catalog.has_table_privilege('rubric_runtime', format('%I.%I', :'app_schema', 'Task'), 'DELETE,TRUNCATE')
  AND NOT pg_catalog.has_table_privilege('rubric_runtime', format('%I.%I', :'app_schema', 'SettlementAttempt'), 'DELETE,TRUNCATE')
) AS runtime_restricted \gset
\if :runtime_restricted
  COMMIT;
\else
  ROLLBACK;
  \echo Existing grants exceed the runtime boundary. Review PUBLIC grants before retrying.
  \quit 1
\endif
