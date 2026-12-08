import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assertHostedSessionPoolerTarget,
  executeHostedDemoSeed,
  HOSTED_SESSION_POOLER_HOST,
  HOSTED_TARGET_PROJECT_REF,
  HostedSeedConflictError,
  runHostedSeedTransaction,
} from "../src/db/hostedSeed.js";

const TEST_ADMIN_PG_URL =
  "postgresql://postgres:postgres@127.0.0.1:55432/postgres";
const TEST_SEED_DB_NAME = "campusfix_hosted_seed_test";
const TEST_SEED_DB_URL = `postgresql://postgres:postgres@127.0.0.1:55432/${TEST_SEED_DB_NAME}`;

describe("Hosted demo seed safety, idempotence, collision aborts, and rollback", () => {
  let pool: Pool;

  beforeAll(async () => {
    const adminPool = new Pool({ connectionString: TEST_ADMIN_PG_URL });
    try {
      await adminPool.query(
        `DROP DATABASE IF EXISTS ${TEST_SEED_DB_NAME} WITH (FORCE)`
      );
      await adminPool.query(`CREATE DATABASE ${TEST_SEED_DB_NAME}`);
    } finally {
      await adminPool.end();
    }

    pool = new Pool({ connectionString: TEST_SEED_DB_URL });
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const migrationSql = fs.readFileSync(
      path.resolve(
        currentDir,
        "../../supabase/migrations/20261208045913_initial_campusfix_schema.sql"
      ),
      "utf8"
    );
    await pool.query(migrationSql);
  });

  beforeEach(async () => {
    // Reset test DB tables between scenarios while preserving the 7 baseline policies
    const client = await pool.connect();
    try {
      await client.query("ALTER TABLE public.agent_tool_traces DISABLE TRIGGER USER");
      await client.query("ALTER TABLE public.request_audit_events DISABLE TRIGGER USER");
      await client.query(
        "TRUNCATE public.agent_tool_traces, public.agent_executions, public.request_audit_events, public.requests, public.user_profiles RESTART IDENTITY CASCADE"
      );
    } finally {
      await client
        .query("ALTER TABLE public.agent_tool_traces ENABLE TRIGGER USER")
        .catch(() => {});
      await client
        .query("ALTER TABLE public.request_audit_events ENABLE TRIGGER USER")
        .catch(() => {});
      client.release();
    }
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
    const adminPool = new Pool({ connectionString: TEST_ADMIN_PG_URL });
    try {
      await adminPool.query(
        `DROP DATABASE IF EXISTS ${TEST_SEED_DB_NAME} WITH (FORCE)`
      );
    } finally {
      await adminPool.end();
    }
  });

  it("enforces exact target project ref and Session Pooler URI validation without echoing secrets", () => {
    const secret = "super-secret-db-pass-never-echoed";
    const validUrl = `postgresql://postgres.${HOSTED_TARGET_PROJECT_REF}:${secret}@${HOSTED_SESSION_POOLER_HOST}:5432/postgres`;

    const ok = assertHostedSessionPoolerTarget({
      targetProjectRef: HOSTED_TARGET_PROJECT_REF,
      databaseUrl: validUrl,
    });
    expect(ok).toEqual({
      projectRef: HOSTED_TARGET_PROJECT_REF,
      host: HOSTED_SESSION_POOLER_HOST,
      port: "5432",
      database: "postgres",
      usernameContainsRef: true,
    });

    expect(() =>
      assertHostedSessionPoolerTarget({
        targetProjectRef: "wrong-project-ref",
        databaseUrl: validUrl,
      })
    ).toThrow(/pgndlvqofguakgqjvsof/);

    // Transaction Pooler port 6543 rejected for one-time advisory-locked seeding
    expect(() =>
      assertHostedSessionPoolerTarget({
        targetProjectRef: HOSTED_TARGET_PROJECT_REF,
        databaseUrl: `postgresql://postgres.${HOSTED_TARGET_PROJECT_REF}:${secret}@${HOSTED_SESSION_POOLER_HOST}:6543/postgres`,
      })
    ).toThrow(/5432/);

    // Wrong host or missing ref in username rejected without echoing password
    for (const badUrl of [
      `postgresql://postgres.${HOSTED_TARGET_PROJECT_REF}:${secret}@db.other.supabase.co:5432/postgres`,
      `postgresql://postgres.otherref:${secret}@${HOSTED_SESSION_POOLER_HOST}:5432/postgres`,
      `postgresql://postgres.${HOSTED_TARGET_PROJECT_REF}:${secret}@${HOSTED_SESSION_POOLER_HOST}:5432/otherdb`,
      `${validUrl}?sslmode=disable`,
    ]) {
      let msg = "";
      try {
        assertHostedSessionPoolerTarget({
          targetProjectRef: HOSTED_TARGET_PROJECT_REF,
          databaseUrl: badUrl,
        });
      } catch (err) {
        msg = (err as Error).message;
      }
      expect(msg).toMatch(/Refusing hosted seed/i);
      expect(msg).not.toContain(secret);
    }
  });

  it("inserts exact 5 users, 6 requests, 1 execution, 2 traces, preserves policies, and is strictly idempotent", async () => {
    const first = await executeHostedDemoSeed({
      targetProjectRef: HOSTED_TARGET_PROJECT_REF,
      databaseUrl: TEST_SEED_DB_URL,
      poolOverride: pool,
      skipPoolerUriValidationForTest: true,
    });

    expect(first.action).toBe("seeded");
    expect(first.inserted.userProfiles).toBe(5);
    expect(first.inserted.requests).toBe(6);
    expect(first.inserted.agentExecutions).toBe(1);
    expect(first.inserted.agentToolTraces).toBe(2);
    expect(first.verifiedCounts.servicePolicies).toBe(7);

    // Verify staff@campusfix.demo has exact facilities-electrical scope and distinct passwords
    const users = await pool.query<{
      email: string;
      role: string;
      queue_scope: string | null;
      password_hash: string;
    }>(
      `SELECT email, role, queue_scope, password_hash FROM public.user_profiles ORDER BY email ASC`
    );
    expect(users.rows.length).toBe(5);
    const staffRow = users.rows.find((u) => u.email === "staff@campusfix.demo");
    expect(staffRow?.queue_scope).toBe("facilities-electrical");
    const uniqueHashes = new Set(users.rows.map((u) => u.password_hash));
    expect(uniqueHashes.size).toBe(5);

    // Re-running performs ZERO writes and returns noop_already_seeded
    const second = await executeHostedDemoSeed({
      targetProjectRef: HOSTED_TARGET_PROJECT_REF,
      databaseUrl: TEST_SEED_DB_URL,
      poolOverride: pool,
      skipPoolerUriValidationForTest: true,
    });
    expect(second.action).toBe("noop_already_seeded");
    expect(second.inserted).toEqual({
      userProfiles: 0,
      requests: 0,
      requestAuditEvents: 0,
      agentExecutions: 0,
      agentToolTraces: 0,
    });
  });

  it("aborts cleanly on partial/colliding data and rolls back on mid-transaction failure", async () => {
    // 1. Insert partial colliding user row and verify seed aborts cleanly
    await pool.query(
      `INSERT INTO public.user_profiles (id, email, full_name, role, queue_scope, password_hash, is_active)
       VALUES ('00000000-0000-4000-8000-000000000999', 'other@campusfix.demo', 'Pre-existing User', 'requester', NULL, '$2b$10$hash', true)`
    );

    await expect(
      executeHostedDemoSeed({
        targetProjectRef: HOSTED_TARGET_PROJECT_REF,
        databaseUrl: TEST_SEED_DB_URL,
        poolOverride: pool,
        skipPoolerUriValidationForTest: true,
      })
    ).rejects.toThrow(HostedSeedConflictError);

    // Existing row untouched, zero partial seed rows added
    const remainingUsers = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM public.user_profiles`
    );
    expect(remainingUsers.rows[0]?.cnt).toBe(1);

    // 2. Verify transaction rollback when a write fails mid-flight (clean empty baseline first)
    await pool.query(`DELETE FROM public.user_profiles`);
    const client = await pool.connect();
    try {
      const proxiedClient = {
        query: async (sql: string, values?: unknown[]) => {
          if (sql.includes("INSERT INTO public.requests")) {
            throw new Error("Simulated failure after user_profiles inserts");
          }
          return client.query(sql, values);
        },
      };

      await expect(
        runHostedSeedTransaction(
          proxiedClient as never,
          HOSTED_TARGET_PROJECT_REF
        )
      ).rejects.toThrow(/Simulated failure/);

      // All 5 user inserts rolled back atomically
      const countAfterRollback = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM public.user_profiles`
      );
      expect(countAfterRollback.rows[0]?.cnt).toBe(0);
    } finally {
      client.release();
    }
  });
});
