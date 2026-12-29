import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { runAgentMigrations } from "../lib/agent/migrations.ts";
import { OPS_AGENT_SCHEMA_SQL } from "../lib/agent/ops-repository.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for database migrations");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, connectionTimeoutMillis: 5000 });
try {
  for (const filename of ["001_evaluation_system.sql", "002_candidate_analytics.sql", "003_strategy_governance.sql"]) {
    await pool.query(await readFile(join(process.cwd(), "db", "migrations", filename), "utf8"));
    console.log(`Applied ${filename}`);
  }
  await pool.query(OPS_AGENT_SCHEMA_SQL);
  await runAgentMigrations(pool);
  console.log("Database migrations complete");
} finally {
  await pool.end();
}
