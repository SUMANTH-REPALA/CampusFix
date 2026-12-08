import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import request from "supertest";
import { parseEnv } from "../src/config/env.js";
import { applyLocalMigrationIfEmpty } from "../src/db/migrate.js";
import {
  createDatabaseHealthChecker,
  createDatabasePool,
} from "../src/db/pool.js";
import { PostgresUserRepository } from "../src/db/repositories.js";
import { seedCampusFixLocalDatabase } from "../src/db/seed.js";
import { createApp } from "../src/app.js";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:55432/campusfix_test";

const TEST_JWT_SECRET = "test-only-campusfix-persistence-secret-0123456789";
const TEST_DEMO_PASSWORD = "CampusFix-Demo-Pass!2026";

describe("PostgreSQL persistence, constraints, restart durability, and append-only triggers", () => {
  let pool: Pool;

  beforeAll(async () => {
    const config = parseEnv({
      NODE_ENV: "test",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: TEST_JWT_SECRET,
      DEMO_SEED_PASSWORD: TEST_DEMO_PASSWORD,
      DATABASE_URL: TEST_DB_URL,
    });
    pool = createDatabasePool(config)!;
    await applyLocalMigrationIfEmpty(pool, TEST_DB_URL);
    await seedCampusFixLocalDatabase(pool, config);
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  it("refuses running local auto-migration against any non-local host", async () => {
    await expect(
      applyLocalMigrationIfEmpty(
        pool,
        "postgresql://postgres:pass@db.example.supabase.co:5432/postgres"
      )
    ).rejects.toThrow(/Refused/);
  });

  it("reports connected & persistenceImplemented=true for healthy DB and unavailable when unreachable", async () => {
    const healthyChecker = createDatabaseHealthChecker(pool, true);
    const healthy = await healthyChecker();
    expect(healthy.connected).toBe(true);
    expect(healthy.status).toBe("connected");
    expect(healthy.persistenceImplemented).toBe(true);

    const deadConfig = parseEnv({
      NODE_ENV: "test",
      JWT_SECRET: TEST_JWT_SECRET,
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:59999/postgres",
    });
    const deadPool = createDatabasePool(deadConfig)!;
    const deadChecker = createDatabaseHealthChecker(deadPool, true);
    const deadHealth = await deadChecker();
    await deadPool.end();

    expect(deadHealth.configured).toBe(true);
    expect(deadHealth.connected).toBe(false);
    expect(deadHealth.status).toBe("unavailable");
  });

  it("enforces append-only triggers blocking UPDATE, DELETE, and TRUNCATE on audit/trace tables", async () => {
    const auditRow = await pool.query<{ id: string }>(
      `SELECT id FROM public.request_audit_events LIMIT 1`
    );
    expect(auditRow.rows.length).toBeGreaterThan(0);
    const auditId = auditRow.rows[0]!.id;

    await expect(
      pool.query(
        `UPDATE public.request_audit_events SET reason = 'tampered' WHERE id = $1`,
        [auditId]
      )
    ).rejects.toThrow(/Append-only/);

    await expect(
      pool.query(`DELETE FROM public.request_audit_events WHERE id = $1`, [
        auditId,
      ])
    ).rejects.toThrow(/Append-only/);

    await expect(
      pool.query(`TRUNCATE TABLE public.request_audit_events`)
    ).rejects.toThrow(/Append-only/);

    const traceRow = await pool.query<{ id: string }>(
      `SELECT id FROM public.agent_tool_traces LIMIT 1`
    );
    expect(traceRow.rows.length).toBeGreaterThan(0);
    const traceId = traceRow.rows[0]!.id;

    await expect(
      pool.query(
        `UPDATE public.agent_tool_traces SET status = 'error' WHERE id = $1`,
        [traceId]
      )
    ).rejects.toThrow(/Append-only/);

    await expect(
      pool.query(`DELETE FROM public.agent_tool_traces WHERE id = $1`, [
        traceId,
      ])
    ).rejects.toThrow(/Append-only/);
  });

  it("persists login, new requests, and traces across fresh server/Pool restarts and handles idempotency", async () => {
    const baseEnv = {
      NODE_ENV: "test",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: TEST_JWT_SECRET,
      DATABASE_URL: TEST_DB_URL,
    };
    const cfg1 = parseEnv(baseEnv);
    const pool1 = createDatabasePool(cfg1)!;
    const app1 = createApp(cfg1, {
      authStore: new PostgresUserRepository(pool1),
      dbPool: pool1,
    });

    const loginRes = await request(app1).post("/api/auth/login").send({
      email: "requester@campusfix.demo",
      password: TEST_DEMO_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.token as string;

    const clientRequestId = crypto.randomUUID();
    const createPayload = {
      title: `Persistence Restart Check ${clientRequestId.slice(0, 8)}`,
      description:
        "Testing restart durability and clientRequestId deduplication against local Postgres 17.",
      building: "Academic Block C",
      locationDetail: "Room 301",
      categoryHint: "IT_NETWORK",
      urgencyHint: "MEDIUM",
      clientRequestId,
    };

    const firstCreate = await request(app1)
      .post("/api/requests")
      .set("Authorization", `Bearer ${token}`)
      .send(createPayload);
    expect(firstCreate.status).toBe(201);
    const createdId = firstCreate.body.request.id as string;

    const dupCreate = await request(app1)
      .post("/api/requests")
      .set("Authorization", `Bearer ${token}`)
      .send(createPayload);
    expect(dupCreate.status).toBe(200);
    expect(dupCreate.body.duplicate).toBe(true);
    expect(dupCreate.body.request.id).toBe(createdId);

    await pool1.end();

    // Simulate full backend restart with brand-new Pool + Express app
    const cfg2 = parseEnv(baseEnv);
    const pool2 = createDatabasePool(cfg2)!;
    const app2 = createApp(cfg2, {
      authStore: new PostgresUserRepository(pool2),
      dbPool: pool2,
    });

    const detailAfterRestart = await request(app2)
      .get(`/api/requests/${createdId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(detailAfterRestart.status).toBe(200);
    expect(detailAfterRestart.body.request.id).toBe(createdId);
    expect(detailAfterRestart.body.toolTraces.length).toBeGreaterThanOrEqual(4);
    expect(detailAfterRestart.body.auditEvents.length).toBeGreaterThanOrEqual(2);

    await pool2.end();
  });
});
