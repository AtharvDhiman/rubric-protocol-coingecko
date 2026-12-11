import { Client } from "pg";

const tables = [
  "Task", "SettlementAttempt", "HumanReviewHold", "AutomationLease", "CoinGeckoUsage",
  "MarketAgent", "MarketRun", "MarketSnapshot", "MarketCommand", "ScoutNotification",
  "ScoutHeartbeat", "ScoutTick", "TelegramSubscription", "TelegramDelivery",
  "MarketStreamHealth", "MarketStreamEvent", "_prisma_migrations",
];

const inventory = `
  SELECT current_user AS principal, current_database() AS database_name,
    current_user = session_user AS uses_login_role,
    current_setting('transaction_read_only') = 'on' AS read_only_transaction,
    n.oid IS NOT NULL AS schema_exists,
    CASE WHEN n.oid IS NULL THEN NULL ELSE pg_catalog.has_schema_privilege(n.oid, 'CREATE') END AS can_create_in_schema,
    (SELECT jsonb_build_object(
      'createInDatabase', pg_catalog.has_database_privilege(db.oid, 'CREATE'),
      'databaseOwner', db.datdba = r.oid,
      'superuser', r.rolsuper, 'createRole', r.rolcreaterole, 'createDatabase', r.rolcreatedb,
      'bypassRls', r.rolbypassrls, 'inherit', r.rolinherit
    ) FROM pg_catalog.pg_roles r WHERE r.rolname = current_user) AS attributes,
    (SELECT jsonb_build_object(
      'direct', count(*) FILTER (WHERE m.member IS NOT NULL),
      'inherited', count(*) FILTER (WHERE pg_catalog.pg_has_role(r.oid, 'USAGE')),
      'settable', count(*) FILTER (WHERE pg_catalog.pg_has_role(r.oid, 'SET')),
      'inheritsNeonOwnerRole', coalesce(bool_or(r.rolname = 'neon_superuser' AND pg_catalog.pg_has_role(r.oid, 'USAGE')), false)
    ) FROM pg_catalog.pg_roles r
      LEFT JOIN pg_catalog.pg_auth_members m ON m.roleid = r.oid AND m.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
      WHERE r.rolname <> current_user AND (m.member IS NOT NULL OR pg_catalog.pg_has_role(r.oid, 'MEMBER'))
    ) AS memberships,
    jsonb_build_object(
      'database', (SELECT coalesce(jsonb_agg(privilege_type ORDER BY privilege_type), '[]')
        FROM pg_catalog.aclexplode(coalesce(db.datacl, pg_catalog.acldefault('d', db.datdba))) WHERE grantee = 0),
      'schema', (SELECT coalesce(jsonb_agg(privilege_type ORDER BY privilege_type), '[]')
        FROM pg_catalog.aclexplode(coalesce(n.nspacl, pg_catalog.acldefault('n', n.nspowner))) WHERE grantee = 0),
      'tablesWithGrants', (SELECT count(*) FROM pg_catalog.pg_class c WHERE c.relnamespace = n.oid AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) WHERE grantee = 0)),
      'sequencesWithGrants', (SELECT count(*) FROM pg_catalog.pg_class c WHERE c.relnamespace = n.oid AND c.relkind = 'S'
        AND EXISTS (SELECT FROM pg_catalog.aclexplode(c.relacl) WHERE grantee = 0)),
      'columnGrants', (SELECT count(*) FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
        WHERE c.relnamespace = n.oid AND EXISTS (SELECT FROM pg_catalog.aclexplode(a.attacl) WHERE grantee = 0)),
      'defaultTableOrSequenceGrants', (SELECT count(*) FROM pg_catalog.pg_default_acl a
        WHERE (a.defaclnamespace = n.oid OR a.defaclnamespace = 0) AND a.defaclobjtype IN ('r','S')
        AND EXISTS (SELECT FROM pg_catalog.aclexplode(a.defaclacl) WHERE grantee = 0))
    ) AS public_grants,
    (SELECT coalesce(jsonb_object_agg(c.relname, jsonb_build_object(
      'owner', c.relowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user),
      'select', pg_catalog.has_table_privilege(c.oid, 'SELECT'),
      'insert', pg_catalog.has_table_privilege(c.oid, 'INSERT'),
      'update', pg_catalog.has_table_privilege(c.oid, 'UPDATE'),
      'delete', pg_catalog.has_table_privilege(c.oid, 'DELETE'),
      'truncate', pg_catalog.has_table_privilege(c.oid, 'TRUNCATE'),
      'grantSelect', pg_catalog.has_table_privilege(c.oid, 'SELECT WITH GRANT OPTION'),
      'rowSecurity', c.relrowsecurity, 'forcedRowSecurity', c.relforcerowsecurity
    )), '{}') FROM pg_catalog.pg_class c
      WHERE c.relnamespace = n.oid AND c.relkind IN ('r', 'p') AND c.relname = ANY($2::text[])
    ) AS app_tables,
    (SELECT ssl FROM pg_catalog.pg_stat_ssl WHERE pid = pg_backend_pid()) AS backend_tls
  FROM pg_catalog.pg_database db LEFT JOIN pg_catalog.pg_namespace n ON n.nspname = $1
  WHERE db.datname = current_database()
`;

async function inspect(connectionString, schema) {
  if (!connectionString) return { status: "missing_configuration" };
  let client;
  try {
    client = new Client({
      connectionString, connectionTimeoutMillis: 4000, query_timeout: 5000,
      application_name: "rubric-release-access-check",
    });
    await client.connect();
    await client.query("BEGIN READ ONLY");
    await client.query("SET LOCAL statement_timeout = '3500ms'");
    const result = await client.query(inventory, [schema, tables]);
    const { principal, database_name, ...catalog } = result.rows[0];
    return {
      status: "inspected", principal, database_name,
      clientTls: client.connection.stream.encrypted === true, ...catalog,
    };
  } catch (error) {
    // Provider errors may contain connection details. Use SQLSTATE only.
    const sqlstate = typeof error?.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) ? error.code : null;
    return { status: "unavailable", sqlstate };
  } finally {
    if (client) await client.end().catch(() => {});
  }
}

export async function inspectDatabaseAccess(env = process.env) {
  const migrationUrl = env.DATABASE_URL_UNPOOLED;
  const migrationSchema = migrationUrl ? URL.canParse(migrationUrl) && new URL(migrationUrl).searchParams.get("schema") : null;
  const [runtime, migration] = await Promise.all([
    inspect(env.DATABASE_URL, env.DATABASE_SCHEMA || "public"),
    inspect(migrationUrl, migrationSchema || "public"),
  ]);
  const { principal: runtimeRole, database_name: runtimeDatabase, ...runtimeSummary } = runtime;
  const { principal: migrationRole, database_name: migrationDatabase, ...migrationSummary } = migration;
  const comparable = runtime.status === "inspected" && migration.status === "inspected";
  return {
    runtime: runtimeSummary, migration: migrationSummary,
    samePrincipal: comparable ? runtimeRole === migrationRole : null,
    sameDatabaseName: comparable ? runtimeDatabase === migrationDatabase : null,
  };
}
