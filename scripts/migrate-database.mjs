import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Pool } from "pg";
import { runAgentMigrations } from "../lib/agent/migrations.ts";
import { OPS_AGENT_SCHEMA_SQL } from "../lib/agent/ops-repository.ts";
import { migrationBody } from "./migrationSql.mjs";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for database migrations");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, connectionTimeoutMillis: 5000 });
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ai-hook-lab-schema-migrations'))");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
    for (const filename of ["001_evaluation_system.sql", "002_candidate_analytics.sql", "003_strategy_governance.sql"]) {
      const sql = await readFile(join(process.cwd(), "db", "migrations", filename), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const existing = await client.query("SELECT checksum FROM schema_migrations WHERE filename = $1", [filename]);
      if (existing.rows.length && existing.rows[0].checksum !== checksum) throw new Error(`Migration changed after application: ${filename}`);
      await client.query(migrationBody(sql));
      await client.query("INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2) ON CONFLICT (filename) DO NOTHING", [filename, checksum]);
      console.log(`${existing.rows.length ? "Verified" : "Applied"} ${filename}`);
    }
    await client.query(OPS_AGENT_SCHEMA_SQL);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  await runAgentMigrations(pool);
  console.log("Database migrations complete");
} finally {
  await pool.end();
}
