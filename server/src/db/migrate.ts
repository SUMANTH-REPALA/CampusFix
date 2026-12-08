import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";
import { isLocalDatabaseHost } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MIGRATION_PATH = path.resolve(
  __dirname,
  "../../../supabase/migrations/20261208045913_initial_campusfix_schema.sql"
);

/**
 * Applies the local initial schema migration ONLY to an isolated local/test PostgreSQL instance
 * when public schema is empty. Refuses to execute against non-local/hosted hosts (Gate A guard).
 */
export async function applyLocalMigrationIfEmpty(
  pool: Pool,
  databaseUrl: string,
  migrationPath = DEFAULT_MIGRATION_PATH
): Promise<{ applied: boolean }> {
  if (!isLocalDatabaseHost(databaseUrl)) {
    throw new Error(
      "Refused: automatic migration helper only runs against local/test databases, never hosted Supabase."
    );
  }

  const check = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM pg_tables
     WHERE schemaname = 'public'`
  );
  const tableCount = Number(check.rows[0]?.count ?? "0");
  if (tableCount > 0) {
    return { applied: false };
  }

  const sql = await fs.readFile(migrationPath, "utf8");
  await pool.query(sql);
  return { applied: true };
}
