import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";

describe("GET /api/health", () => {
  it("returns service health status without exposing secrets", async () => {
    const secretSentinel = "super-secret-value-never-returned";
    const config = parseEnv({
      NODE_ENV: "test",
      PORT: "4000",
      CORS_ORIGIN: "http://localhost:5173",
      JWT_SECRET: "test-only-jwt-secret-that-is-at-least-32-chars",
      GEMINI_API_KEY: secretSentinel,
      SUPABASE_URL: "https://pgndlvqofguakgqjvsof.supabase.co",
      SUPABASE_SECRET_KEY: secretSentinel,
    });

    const app = createApp(config);
    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe("campusfix-api");
    expect(res.body.database).toEqual({
      configured: true,
      engine: "postgresql",
    });
    expect(res.body.ai).toEqual({
      configured: true,
      model: "gemini-3.8-flash",
    });
    expect(JSON.stringify(res.body)).not.toContain(secretSentinel);
  });
});
