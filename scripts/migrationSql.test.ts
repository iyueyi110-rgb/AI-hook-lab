import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { migrationBody } from "./migrationSql.mjs";

test("strategy SQL participates in the caller's schema and checksum transaction", async () => {
  const raw = await readFile(new URL("../db/migrations/003_strategy_governance.sql", import.meta.url), "utf8");
  const body = migrationBody(raw);
  assert.doesNotMatch(body, /^\s*BEGIN;/);
  assert.doesNotMatch(body, /COMMIT;\s*$/);
  assert.match(body, /CREATE TABLE IF NOT EXISTS content_strategy_card/);
  assert.throws(() => migrationBody("BEGIN; CREATE TABLE foo (id text);"), /incomplete transaction/);
});

test("candidate analytics migration can rebuild tables after the rollback", async () => {
  const raw = await readFile(new URL("../db/migrations/002_candidate_analytics.sql", import.meta.url), "utf8");
  assert.match(migrationBody(raw), /CREATE TABLE IF NOT EXISTS hook_generation_task/);
  assert.match(migrationBody(raw), /CREATE OR REPLACE VIEW hook_candidate_funnel/);
  const script = await readFile(new URL("./migrate-database.mjs", import.meta.url), "utf8");
  assert.match(script, /await client\.query\(migrationBody\(sql\)\)/);
  assert.doesNotMatch(script, /if \(existing\.rows\.length\)\s*\{[^}]*continue/);
});
