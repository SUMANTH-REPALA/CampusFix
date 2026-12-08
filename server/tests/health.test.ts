import { Client } from "pg";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { assertProductionDatabaseReady } from "../src/index.js";
import { parseEnv } from "../src/config/env.js";
import {
  createDatabaseHealthChecker,
  createDatabasePool,
} from "../src/db/pool.js";

describe("GET /api/health", () => {
  it("reports not_configured when DATABASE_URL is absent without leaking secrets", async () => {
    const secretSentinel = "super-secret-value-never-returned";
    const config = parseEnv({
      NODE_ENV: "test",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: "test-only-jwt-secret-that-is-at-least-32-chars",
      GEMINI_API_KEY: secretSentinel,
    });

    const app = createApp(config);
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe("campusfix-api");
    expect(res.body.database).toEqual({
      configured: false,
      connected: false,
      status: "not_configured",
      engine: "postgresql",
      persistenceImplemented: false,
    });
    expect(res.body.ai).toEqual({
      configured: true,
      model: "gemini-3.8-flash",
    });
    expect(JSON.stringify(res.body)).not.toContain(secretSentinel);
  });

  it("distinguishes configured+connected from configured+unavailable and enforces TLS on remote pools", async () => {
    const secretPassword = "db-secret-password-sentinel";
    const config = parseEnv({
      NODE_ENV: "test",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: "test-only-jwt-secret-that-is-at-least-32-chars",
      DATABASE_URL: `postgresql://postgres:${secretPassword}@db.example.supabase.co:5432/postgres`,
    });

    const pool = createDatabasePool(config);
    expect(pool).not.toBeNull();
    expect(pool?.options.max).toBe(5);
    expect(pool?.options.ssl).toEqual({ rejectUnauthorized: true });
    await pool?.end();

    // Verify pg's internal ConnectionParameters preserves rejectUnauthorized: true even when ?sslmode=require is present
    const sslModeConfig = parseEnv({
      ...config,
      PORT: String(config.PORT),
      DATABASE_URL: `postgresql://postgres.ref:${secretPassword}@pooler.example.supabase.com:5432/postgres?sslmode=require`,
    });
    const sslModePool = createDatabasePool(sslModeConfig);
    expect(sslModePool).not.toBeNull();
    const client = new Client(sslModePool!.options);
    expect(client.connectionParameters.ssl).toEqual({
      rejectUnauthorized: true,
    });
    await sslModePool?.end();

    const connectedApp = createApp(config, {
      dbHealthChecker: async () => ({
        configured: true,
        connected: true,
        status: "connected",
        engine: "postgresql",
        persistenceImplemented: false,
      }),
    });
    const connectedRes = await request(connectedApp).get("/api/health");
    expect(connectedRes.status).toBe(200);
    expect(connectedRes.body.ok).toBe(true);
    expect(connectedRes.body.database.status).toBe("connected");

    const unavailableApp = createApp(config, {
      dbHealthChecker: createDatabaseHealthChecker({
        query: async () => {
          throw new Error(`connection refused for ${secretPassword}`);
        },
      } as never),
    });
    const unavailableRes = await request(unavailableApp).get("/api/health");
    expect(unavailableRes.status).toBe(503);
    expect(unavailableRes.body.ok).toBe(false);
    expect(unavailableRes.body.database.configured).toBe(true);
    expect(unavailableRes.body.database.connected).toBe(false);
    expect(unavailableRes.body.database.status).toBe("unavailable");
    expect(unavailableRes.body.database.persistenceImplemented).toBe(false);
    expect(JSON.stringify(unavailableRes.body)).not.toContain(secretPassword);
  });

  it("fails closed in production mode when database is missing or unavailable", async () => {
    const prodConfig = parseEnv({
      NODE_ENV: "production",
      PORT: "4000",
      CORS_ORIGIN: "https://campusfix.example.com",
      JWT_SECRET: "prod-only-jwt-secret-that-is-at-least-32-chars",
      DATABASE_URL: "postgresql://postgres:secret@db.example.supabase.co:5432/postgres",
    });

    const unconfiguredProdApp = createApp(prodConfig);
    const unconfiguredRes = await request(unconfiguredProdApp).get("/api/health");
    expect(unconfiguredRes.status).toBe(503);
    expect(unconfiguredRes.body.ok).toBe(false);
    expect(unconfiguredRes.body.database.persistenceImplemented).toBe(false);

    await expect(
      assertProductionDatabaseReady(prodConfig, null)
    ).rejects.toThrow(/DATABASE_URL is required in production/i);

    await expect(
      assertProductionDatabaseReady(prodConfig, {
        query: async () => {
          throw new Error("connection failed");
        },
      } as never)
    ).rejects.toThrow(/SELECT 1/i);
  });

  it("supports X-Forwarded-For under reverse proxy and optional DATABASE_SSL_CA PEM normalization", async () => {
    const config = parseEnv({
      NODE_ENV: "test",
      PORT: "4000",
      CORS_ORIGIN: "https://preview.campusfix.example",
      JWT_SECRET: "test-only-jwt-secret-that-is-at-least-32-chars",
      DATABASE_URL:
        "postgresql://postgres:secret@aws-1.pooler.supabase.com:6543/postgres",
      DATABASE_SSL_CA:
        "-----BEGIN CERTIFICATE-----\\nTESTCERTLINE\\n-----END CERTIFICATE-----",
      PG_POOL_MAX: "2",
    });

    const pool = createDatabasePool(config);
    expect(pool?.options.max).toBe(2);
    expect(pool?.options.ssl).toEqual({
      rejectUnauthorized: true,
      ca: "-----BEGIN CERTIFICATE-----\nTESTCERTLINE\n-----END CERTIFICATE-----",
    });
    await pool?.end();

    const app = createApp(config, {
      dbHealthChecker: async () => ({
        configured: true,
        connected: true,
        status: "connected",
        engine: "postgresql",
        persistenceImplemented: true,
      }),
    });

    const res = await request(app)
      .get("/api/health")
      .set("X-Forwarded-For", "203.0.113.42");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});
